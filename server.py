import os
import sys
import json
import time
import queue
import sqlite3
import threading
from http.server import SimpleHTTPRequestHandler, HTTPServer

PORT = 8000
clients = []
clients_lock = threading.Lock()
db_lock = threading.Lock()

# ==================== DATABASE INITIALIZATION ====================
def init_db():
    with db_lock:
        conn = sqlite3.connect('database.db')
        cursor = conn.cursor()
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                role TEXT NOT NULL,
                full_name TEXT NOT NULL,
                roll_no TEXT NOT NULL,
                balance INTEGER DEFAULT 500,
                vehicle_info TEXT,
                plate_no TEXT
            )
        ''')
        # Insert a default rider and captain for easier testing out-of-the-box
        try:
            cursor.execute('''
                INSERT INTO users (username, password, role, full_name, roll_no, balance)
                VALUES ('rider1', 'password', 'rider', 'Aarav K. Mehta', 'CS24B1052', 520)
            ''')
            cursor.execute('''
                INSERT INTO users (username, password, role, full_name, roll_no, balance, vehicle_info, plate_no)
                VALUES ('captain1', 'password', 'captain', 'Sanjay Sharma', 'CS22B084', 0, 'Royal Enfield Classic (Black)', 'TN-07-CS-2025')
            ''')
        except sqlite3.IntegrityError:
            pass # Already exists
            
        conn.commit()
        conn.close()

class RealtimeHTTPHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/events':
            # Server-Sent Events (SSE) connection endpoint
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('Connection', 'keep-alive')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            
            q = queue.Queue()
            with clients_lock:
                clients.append(q)
                
            print(f"[SSE] Client connected. Total listening clients: {len(clients)}")
            
            try:
                while True:
                    try:
                        # Wait for a message to broadcast
                        msg = q.get(timeout=15)
                        self.wfile.write(f"data: {json.dumps(msg)}\n\n".encode('utf-8'))
                        self.wfile.flush()
                    except queue.Empty:
                        # Send empty keep-alive ping
                        self.wfile.write("data: {}\n\n".encode('utf-8'))
                        self.wfile.flush()
            except Exception as e:
                pass
            finally:
                with clients_lock:
                    if q in clients:
                        clients.remove(q)
                print(f"[SSE] Client disconnected. Total listening clients: {len(clients)}")
        else:
            # Serve static assets
            super().do_GET()

    def do_POST(self):
        self.send_response_only = False
        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length).decode('utf-8') if content_length > 0 else ""

        if self.path == '/broadcast':
            try:
                msg = json.loads(post_data)
                with clients_lock:
                    for q in clients:
                        q.put(msg)
                self.send_json_response(200, {"status": "broadcasted"})
            except Exception as e:
                self.send_json_response(400, {"error": str(e)})

        elif self.path == '/api/register':
            try:
                data = json.loads(post_data)
                username = data.get('username')
                password = data.get('password')
                role = data.get('role')
                full_name = data.get('fullName')
                roll_no = data.get('rollNo')
                vehicle_info = data.get('vehicleInfo', '')
                plate_no = data.get('plateNo', '')
                
                if not username or not password or not role or not full_name or not roll_no:
                    self.send_json_response(400, {"error": "Missing required fields"})
                    return
                
                with db_lock:
                    conn = sqlite3.connect('database.db')
                    cursor = conn.cursor()
                    try:
                        cursor.execute('''
                            INSERT INTO users (username, password, role, full_name, roll_no, balance, vehicle_info, plate_no)
                            VALUES (?, ?, ?, ?, ?, 500, ?, ?)
                        ''', (username, password, role, full_name, roll_no, vehicle_info, plate_no))
                        conn.commit()
                        self.send_json_response(200, {"status": "success", "message": "User registered successfully!"})
                    except sqlite3.IntegrityError:
                        self.send_json_response(400, {"error": "Username already exists"})
                    finally:
                        conn.close()
            except Exception as e:
                self.send_json_response(500, {"error": str(e)})

        elif self.path == '/api/login':
            try:
                data = json.loads(post_data)
                username = data.get('username')
                password = data.get('password')
                
                if not username or not password:
                    self.send_json_response(400, {"error": "Username and password required"})
                    return
                
                with db_lock:
                    conn = sqlite3.connect('database.db')
                    cursor = conn.cursor()
                    cursor.execute('''
                        SELECT username, role, full_name, roll_no, balance, vehicle_info, plate_no
                        FROM users
                        WHERE username = ? AND password = ?
                    ''', (username, password))
                    user = cursor.fetchone()
                    conn.close()
                    
                if user:
                    self.send_json_response(200, {
                        "username": user[0],
                        "role": user[1],
                        "fullName": user[2],
                        "rollNo": user[3],
                        "balance": user[4],
                        "vehicleInfo": user[5],
                        "plateNo": user[6]
                    })
                else:
                    self.send_json_response(401, {"error": "Invalid username or password"})
            except Exception as e:
                self.send_json_response(500, {"error": str(e)})

        elif self.path == '/api/update_balance':
            try:
                data = json.loads(post_data)
                username = data.get('username')
                new_balance = data.get('balance')
                
                if not username or new_balance is None:
                    self.send_json_response(400, {"error": "Username and balance required"})
                    return
                
                with db_lock:
                    conn = sqlite3.connect('database.db')
                    cursor = conn.cursor()
                    cursor.execute('''
                        UPDATE users SET balance = ? WHERE username = ?
                    ''', (new_balance, username))
                    conn.commit()
                    conn.close()
                    
                self.send_json_response(200, {"status": "success", "balance": new_balance})
            except Exception as e:
                self.send_json_response(500, {"error": str(e)})
        else:
            self.send_response(404)
            self.end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', '*')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.end_headers()

    def send_json_response(self, status, payload):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode('utf-8'))

def run_server():
    init_db()
    server_address = ('', PORT)
    httpd = HTTPServer(server_address, RealtimeHTTPHandler)
    print(f"\n=======================================================")
    print(f" Campus Pilot SQLite Real-Time Server running on port {PORT}")
    print(f" Serving folder: {os.getcwd()}")
    print(f" Access locally: http://localhost:{PORT}")
    print(f" Access on Wi-Fi network: http://<your-ip-address>:{PORT}")
    print(f"=======================================================\n")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer shutting down.")
        httpd.server_close()

if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    run_server()
