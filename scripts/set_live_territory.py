from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("""
    UPDATE games 
    SET status = 'live', 
        live_at = clock_timestamp() - interval '5 seconds'
    WHERE code = 'RSWU'
""")
conn.commit()
print("Territory Pulse live rows:", cur.rowcount)
conn.close()
