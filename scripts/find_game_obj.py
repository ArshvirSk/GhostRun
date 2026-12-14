from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("SELECT prosrc FROM pg_proc WHERE proname = 'get_game_state'")
src = cur.fetchone()[0]
idx = src.find("'game',")
print(src[idx+1000:idx+2500])
