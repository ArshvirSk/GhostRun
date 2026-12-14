from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("SELECT proname FROM pg_proc WHERE proname LIKE '%relay%' OR proname LIKE '%package%' OR proname LIKE '%extract%'")
for r in cur.fetchall():
    print("PROC:", r[0])
conn.close()
