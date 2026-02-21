import sqlite3

DB_NAME = "backend/dementia.db"

def seed_data():
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    
    person_id = "Yeshas"
    transcript = "Test transcript."
    summary = "User discussed previous health projects and memory tasks."
    
    print(f"Seeding DB for {person_id}...")
    cursor.execute("INSERT INTO conversations (person_id, transcript, summary) VALUES (?, ?, ?)", 
                   (person_id, transcript, summary))
    conn.commit()
    conn.close()
    print("Seeded successfully.")

if __name__ == "__main__":
    seed_data()
