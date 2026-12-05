import csv
import os
import sqlite3

DB_PATH = "retail_dw.db"

TABLES = {
    "fact_sales": "fact_sales_normalized.csv",
    "dim_campaigns": "dim_campaigns.csv",
    "dim_customers": "dim_customers.csv",
    "dim_dates": "dim_dates.csv",
    "dim_products": "dim_products.csv",
    "dim_salespersons": "dim_salespersons.csv",
    "dim_stores": "dim_stores.csv",
}

def infer_type(col_name):
    if col_name.endswith("_sk"):
        return "INTEGER"
    if col_name in ("total_amount", "campaign_budget"):
        return "REAL"
    if col_name in ("year", "month", "day", "quarter"):
        return "INTEGER"
    return "TEXT"

def build_warehouse():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)

    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    for table_name, csv_file in TABLES.items():
        if not os.path.exists(csv_file):
            raise FileNotFoundError(f"Missing required CSV file: {csv_file}")

        with open(csv_file, mode="r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            cols = reader.fieldnames
            col_defs = ", ".join(f'"{c}" {infer_type(c)}' for c in cols)
            cur.execute(f'CREATE TABLE "{table_name}" ({col_defs});')

            placeholders = ", ".join("?" for _ in cols)
            col_names = ", ".join(f'"{c}"' for c in cols)
            insert_sql = f'INSERT INTO "{table_name}" ({col_names}) VALUES ({placeholders});'

            rows = []
            for r in reader:
                row_vals = []
                for c in cols:
                    val = r[c].strip() if r[c] is not None else None
                    if val == "" or val is None:
                        row_vals.append(None)
                    elif infer_type(c) == "INTEGER":
                        row_vals.append(int(float(val)))
                    elif infer_type(c) == "REAL":
                        row_vals.append(float(val))
                    else:
                        row_vals.append(val)
                rows.append(tuple(row_vals))

            cur.executemany(insert_sql, rows)
            print(f"Loaded {len(rows):,} rows into {table_name}")

    # Create indexes on Star Schema foreign keys for instant dashboard filtering
    cur.executescript("""
        CREATE INDEX idx_fact_customer ON fact_sales(customer_sk);
        CREATE INDEX idx_fact_product ON fact_sales(product_sk);
        CREATE INDEX idx_fact_store ON fact_sales(store_sk);
        CREATE INDEX idx_fact_salesperson ON fact_sales(salesperson_sk);
        CREATE INDEX idx_fact_campaign ON fact_sales(campaign_sk);
        CREATE INDEX idx_fact_date ON fact_sales(SUBSTR(sales_date, 1, 10));
        CREATE INDEX idx_dim_date ON dim_dates(full_date);
    """)

    # Create an integrated Star Schema Analytical View joining all 7 tables
    cur.execute("""
        CREATE VIEW vw_executive_sales AS
        SELECT
            f.sales_sk,
            f.sales_id,
            f.total_amount,
            SUBSTR(f.sales_date, 1, 10) AS order_date,
            COALESCE(d.year, CAST(SUBSTR(f.sales_date, 1, 4) AS INTEGER)) AS year,
            COALESCE(d.month, CAST(SUBSTR(f.sales_date, 6, 2) AS INTEGER)) AS month,
            COALESCE(d.quarter, 1) AS quarter,
            d.weekday,
            p.product_sk,
            p.product_name,
            p.category,
            p.brand,
            p.origin_location,
            s.store_sk,
            s.store_name,
            s.store_type,
            s.store_location,
            c.customer_sk,
            c.customer_segment,
            c.residential_location,
            sp.salesperson_sk,
            sp.salesperson_name,
            sp.salesperson_role,
            cp.campaign_sk,
            COALESCE(cp.campaign_name, 'Organic / No Campaign') AS campaign_name,
            COALESCE(cp.campaign_budget, 0) AS campaign_budget
        FROM fact_sales f
        LEFT JOIN dim_dates d ON SUBSTR(f.sales_date, 1, 10) = d.full_date
        LEFT JOIN dim_products p ON f.product_sk = p.product_sk
        LEFT JOIN dim_stores s ON f.store_sk = s.store_sk
        LEFT JOIN dim_customers c ON f.customer_sk = c.customer_sk
        LEFT JOIN dim_salespersons sp ON f.salesperson_sk = sp.salesperson_sk
        LEFT JOIN dim_campaigns cp ON f.campaign_sk = cp.campaign_sk;
    """)

    conn.commit()
    conn.close()
    print("\nSuccess! Star Schema Data Warehouse built at:", DB_PATH)

if __name__ == "__main__":
    build_warehouse()