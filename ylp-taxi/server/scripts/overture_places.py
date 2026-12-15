# Extract Overture Maps places around Yellapur to a CSV. Needs: pip install duckdb
# Usage: python scripts/overture_places.py <release e.g. 2026-11-18.0> [out.csv]
import duckdb, sys
con = duckdb.connect()
con.sql("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2';")
# find latest release
rel = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else 'overture.csv'
lat, lng, d = 14.9651, 74.7105, 0.19   # ~20 km box
q = f"""
COPY (
SELECT id, names.primary AS name, coalesce(taxonomy.primary, basic_category) AS category, basic_category, operating_status, sources[1].dataset AS source, sources[1].license AS license,
       ST_Y(geometry) AS lat, ST_X(geometry) AS lng,
       addresses[1].freeform AS address, confidence
FROM read_parquet('s3://overturemaps-us-west-2/release/{rel}/theme=places/type=place/*', hive_partitioning=1)
WHERE bbox.xmin BETWEEN {lng-d} AND {lng+d} AND bbox.ymin BETWEEN {lat-d} AND {lat+d}
) TO '{out}' (HEADER, DELIMITER ',');
"""
con.sql(q)
print(con.sql(f"SELECT count(*), count(DISTINCT category) FROM '{out}'").fetchall())
print(con.sql(f"SELECT category, count(*) n FROM '{out}' GROUP BY 1 ORDER BY 2 DESC LIMIT 25").fetchall())
