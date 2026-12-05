from datetime import datetime
import os
import sqlite3
from flask import Flask, jsonify, render_template, request
from etl import DB_PATH, build_warehouse

app = Flask(__name__)


def get_db():
    if not os.path.exists(DB_PATH):
        build_warehouse()
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.row_factory = sqlite3.Row
    return conn


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/filters")
def get_filters():
    conn = get_db()
    years = [
        r["year"]
        for r in conn.execute(
            "SELECT DISTINCT year FROM vw_executive_sales WHERE year IS NOT NULL ORDER BY year"
        ).fetchall()
    ]
    categories = [
        r["category"]
        for r in conn.execute(
            "SELECT DISTINCT category FROM vw_executive_sales WHERE category IS NOT NULL ORDER BY category"
        ).fetchall()
    ]
    store_types = [
        r["store_type"]
        for r in conn.execute(
            "SELECT DISTINCT store_type FROM vw_executive_sales WHERE store_type IS NOT NULL ORDER BY store_type"
        ).fetchall()
    ]
    segments = [
        r["customer_segment"]
        for r in conn.execute(
            "SELECT DISTINCT customer_segment FROM vw_executive_sales WHERE customer_segment IS NOT NULL ORDER BY customer_segment"
        ).fetchall()
    ]
    conn.close()
    return jsonify({
        "years": years,
        "categories": categories,
        "store_types": store_types,
        "segments": segments,
    })


@app.route("/api/dashboard")
def get_dashboard_data():
    year = request.args.get("year", "All")
    category = request.args.get("category", "All")
    store_type = request.args.get("store_type", "All")
    segment = request.args.get("segment", "All")

    conditions = ["1=1"]
    params = []

    if year != "All":
        conditions.append("year = ?")
        params.append(int(year))
    if category != "All":
        conditions.append("category = ?")
        params.append(category)
    if store_type != "All":
        conditions.append("store_type = ?")
        params.append(store_type)
    if segment != "All":
        conditions.append("customer_segment = ?")
        params.append(segment)

    where_clause = " AND ".join(conditions)
    conn = get_db()

    # 1. Executive KPIs
    kpi_row = conn.execute(
        f"""
        SELECT
            COALESCE(SUM(total_amount), 0) AS total_revenue,
            COUNT(sales_sk) AS total_orders,
            COALESCE(AVG(total_amount), 0) AS aov,
            COUNT(DISTINCT customer_sk) AS active_customers
        FROM vw_executive_sales
        WHERE {where_clause}
    """,
        params,
    ).fetchone()

    # 2. Monthly Revenue Trend (Time-Series)
    trend_rows = conn.execute(
        f"""
        SELECT
            PRINTF('%04d-%02d', year, month) AS period,
            ROUND(SUM(total_amount), 2) AS revenue,
            COUNT(sales_sk) AS orders
        FROM vw_executive_sales
        WHERE {where_clause} AND year IS NOT NULL AND month IS NOT NULL
        GROUP BY year, month
        ORDER BY year, month
    """,
        params,
    ).fetchall()

    # 3. Revenue by Product Category
    category_rows = conn.execute(
        f"""
        SELECT
            COALESCE(category, 'Unknown') AS category,
            ROUND(SUM(total_amount), 2) AS revenue,
            COUNT(sales_sk) AS orders
        FROM vw_executive_sales
        WHERE {where_clause}
        GROUP BY category
        ORDER BY revenue DESC
    """,
        params,
    ).fetchall()

    # 4. Top 10 Products by Revenue
    top_products = conn.execute(
        f"""
        SELECT
            COALESCE(product_name, 'Unknown') AS product_name,
            COALESCE(category, '') AS category,
            ROUND(SUM(total_amount), 2) AS revenue
        FROM vw_executive_sales
        WHERE {where_clause}
        GROUP BY product_sk, product_name, category
        ORDER BY revenue DESC
        LIMIT 10
    """,
        params,
    ).fetchall()

    # 5. Store Channel & Location Performance
    store_rows = conn.execute(
        f"""
        SELECT
            COALESCE(store_type, 'Unknown') AS store_type,
            ROUND(SUM(total_amount), 2) AS revenue,
            COUNT(DISTINCT store_sk) AS store_count
        FROM vw_executive_sales
        WHERE {where_clause}
        GROUP BY store_type
        ORDER BY revenue DESC
    """,
        params,
    ).fetchall()

    # 6. Marketing Campaign ROI / ROAS Performance
    campaign_rows = conn.execute(
        f"""
        SELECT
            campaign_name,
            MAX(campaign_budget) AS budget,
            ROUND(SUM(total_amount), 2) AS revenue,
            CASE
                WHEN MAX(campaign_budget) > 0 THEN ROUND(SUM(total_amount) / MAX(campaign_budget), 2)
                ELSE 0
            END AS roas
        FROM vw_executive_sales
        WHERE {where_clause} AND campaign_sk IS NOT NULL
        GROUP BY campaign_sk, campaign_name
        ORDER BY revenue DESC
        LIMIT 8
    """,
        params,
    ).fetchall()

    # 7. Top Salespersons Leaderboard
    salesperson_rows = conn.execute(
        f"""
        SELECT
            COALESCE(salesperson_name, 'Unassigned') AS salesperson_name,
            COALESCE(salesperson_role, '') AS role,
            ROUND(SUM(total_amount), 2) AS revenue,
            COUNT(sales_sk) AS deals
        FROM vw_executive_sales
        WHERE {where_clause}
        GROUP BY salesperson_sk, salesperson_name, salesperson_role
        ORDER BY revenue DESC
        LIMIT 8
    """,
        params,
    ).fetchall()

    conn.close()

    return jsonify({
        "kpis": {
            "total_revenue": round(kpi_row["total_revenue"], 2),
            "total_orders": kpi_row["total_orders"],
            "aov": round(kpi_row["aov"], 2),
            "active_customers": kpi_row["active_customers"],
        },
        "trend": [dict(r) for r in trend_rows],
        "categories": [dict(r) for r in category_rows],
        "top_products": [dict(r) for r in top_products],
        "stores": [dict(r) for r in store_rows],
        "campaigns": [dict(r) for r in campaign_rows],
        "salespersons": [dict(r) for r in salesperson_rows],
    })


@app.route("/api/sales", methods=["POST"])
def create_sale():
    payload = request.get_json(force=True)
    conn = get_db()
    cur = conn.cursor()

    next_sk = (cur.execute("SELECT COALESCE(MAX(sales_sk), 0) FROM fact_sales").fetchone()[0]) + 1
    sales_id = f"SALES_{next_sk:07d}"
    sales_date = payload.get("sales_date") or datetime.now().strftime("%Y-%m-%dT%H:%M:%S")

    cur.execute(
        """
        INSERT INTO fact_sales (
            sales_sk, sales_id, customer_sk, product_sk, store_sk,
            salesperson_sk, campaign_sk, sales_date, total_amount
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """,
        (
            next_sk,
            sales_id,
            int(payload["customer_sk"]),
            int(payload["product_sk"]),
            int(payload["store_sk"]),
            int(payload["salesperson_sk"]),
            int(payload["campaign_sk"]) if payload.get("campaign_sk") else None,
            sales_date,
            float(payload["total_amount"]),
        ),
    )
    conn.commit()
    conn.close()
    return jsonify({"status": "created", "sales_sk": next_sk, "sales_id": sales_id}), 201


if __name__ == "__main__":
    app.run(debug=True, port=5000)