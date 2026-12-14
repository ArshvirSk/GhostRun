from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("""
SELECT proname, proargnames
FROM pg_proc 
WHERE proname IN ('set_extraction_location', 'set_target', 'set_jail_location');
""")
for r in cur.fetchall():
    print(r)
