from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("UPDATE games SET status = 'live', live_at = clock_timestamp() - interval '5 seconds' WHERE code = 'X2HD'")
conn.commit()
print("Updated game X2HD to LIVE!")
conn.close()
