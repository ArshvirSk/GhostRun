from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("""
    UPDATE games 
    SET status = 'ended', 
        winner = 'runners', 
        end_reason = 'beat_ghost' 
    WHERE code = '7ZVN'
""")
conn.commit()
print("Ghost Duel ended rows:", cur.rowcount)
conn.close()
