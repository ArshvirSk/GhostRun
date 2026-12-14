from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("SELECT prosrc FROM pg_proc WHERE proname = 'start_game'")
src = cur.fetchone()[0]
idx = src.find("extraction")
print(src[idx-100:idx+400])
conn.close()
