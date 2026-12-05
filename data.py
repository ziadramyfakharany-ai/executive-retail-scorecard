import csv, glob

for f in sorted(glob.glob("*.csv")):
    with open(f, mode="r", encoding="utf-8-sig") as file:
        reader = csv.DictReader(file)
        first_row = next(reader, None)
        print(f"FILE: {f}")
        print("COLS:", reader.fieldnames)
        print("SAMPLE:", first_row)
        print("-" * 50)