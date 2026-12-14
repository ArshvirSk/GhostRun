from _db import connect_db

conn = connect_db()
cur = conn.cursor()
cur.execute("""
    UPDATE games 
    SET status = 'ended', 
        winner = 'hunters', 
        end_reason = 'sector_dominance' 
    WHERE code = 'RSWU'
""")
conn.commit()
print("Territory Pulse ended rows:", cur.rowcount)
conn.close()
