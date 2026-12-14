from _db import connect_db

conn = connect_db()
cur = conn.cursor()

cur.execute("SELECT prosrc FROM pg_proc WHERE proname = 'get_game_state'")
proc = cur.fetchone()
print("GET_GAME_STATE:")
print(proc[0])
