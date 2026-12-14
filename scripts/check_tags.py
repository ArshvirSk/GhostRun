from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("SELECT prosrc FROM pg_proc WHERE proname = 'apply_tag'")
print(cur.fetchone()[0])
conn.close()
