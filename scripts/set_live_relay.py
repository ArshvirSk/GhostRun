from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("UPDATE games SET status = 'live', live_at = clock_timestamp() - interval '5 seconds' WHERE code = 'M6F8'")
conn.commit()
print("Updated game M6F8 to LIVE!")
conn.close()
