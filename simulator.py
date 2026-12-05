import random
import sqlite3
import time
from datetime import datetime

DB_PATH = "retail_dw.db"

def get_valid_keys(conn):
    cur = conn.cursor()
    customers = [r[0] for r in cur.execute("SELECT customer_sk FROM dim_customers").fetchall()]
    products = [r[0] for r in cur.execute("SELECT product_sk FROM dim_products").fetchall()]
    stores = [r[0] for r in cur.execute("SELECT store_sk FROM dim_stores").fetchall()]
    salespersons = [r[0] for r in cur.execute("SELECT salesperson_sk FROM dim_salespersons").fetchall()]
    campaigns = [r[0] for r in cur.execute("SELECT campaign_sk FROM dim_campaigns").fetchall()]
    return customers, products, stores, salespersons, campaigns

def run_live_stream(interval_seconds=5):
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.execute("PRAGMA journal_mode=WAL;")  # Allows simultaneous reads by Flask & writes by Simulator
    customers, products, stores, salespersons, campaigns = get_valid_keys(conn)

    cur = conn.cursor()
    next_sk = (cur.execute("SELECT COALESCE(MAX(sales_sk), 0) FROM fact_sales").fetchone()[0]) + 1

    print(f"Live POS stream started! Inserting new orders every {interval_seconds}s (Press Ctrl+C to stop)...\n")

    try:
        while True:
            # Generate 1 to 3 realistic transactions per tick
            batch_size = random.randint(1, 3)
            now_iso = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")

            for _ in range(batch_size):
                sales_id = f"SALES_{next_sk:07d}"
                cust_sk = random.choice(customers)
                prod_sk = random.choice(products)
                store_sk = random.choice(stores)
                sp_sk = random.choice(salespersons)
                camp_sk = random.choice(campaigns) if random.random() > 0.25 else None
                amount = round(random.uniform(120.0, 4800.0), 2)

                cur.execute("""
                    INSERT INTO fact_sales (
                        sales_sk, sales_id, customer_sk, product_sk, store_sk,
                        salesperson_sk, campaign_sk, sales_date, total_amount
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (next_sk, sales_id, cust_sk, prod_sk, store_sk, sp_sk, camp_sk, now_iso, amount))

                print(f"[+{now_iso}] New Order {sales_id} | Amount: ${amount:,.2f} | Store SK: {store_sk} | Product SK: {prod_sk}")
                next_sk += 1

            conn.commit()
            time.sleep(interval_seconds)

    except KeyboardInterrupt:
        print("\nLive POS stream stopped.")
    finally:
        conn.close()

if __name__ == "__main__":
    run_live_stream(interval_seconds=5)