import requests
import json

BASE_URL = "http://127.0.0.1:5000"

def test_endpoint(name, url, method="GET", data=None):
    print(f"Testing {name} ({url})...")
    try:
        if method == "GET":
            response = requests.get(url)
        else:
            headers = {'Content-Type': 'application/json'}
            response = requests.post(url, headers=headers, json=data)
        
        print(f"Status: {response.status_code}")
        print(f"Response: {response.text[:200]}") # Print first 200 chars
        return response.status_code == 200
    except Exception as e:
        print(f"FAILED: {e}")
        return False

print("--- STARTING BACKEND TESTS ---")

# 1. Health Check
test_endpoint("Health Check", f"{BASE_URL}/health")

# 2. Test Route
test_endpoint("Test Route", f"{BASE_URL}/test")

# 3. Save Conversation (Generates Summary Offline)
test_endpoint("Save Conversation (Guest)", f"{BASE_URL}/save_conversation", "POST", {
    "transcript": "Hello, I am looking for my keys. I think I left them on the table.", 
    "person_id": "TestUser"
})

# 4. Get Last Summary
test_endpoint("Get Last Summary (TestUser)", f"{BASE_URL}/get_last_summary/TestUser")

# 5. Translate Route (Mock - Offline Passthrough)
test_endpoint("Translate (Mock)", f"{BASE_URL}/translate", "POST", {"text": "Hello world", "target_lang": "hi"})

print("--- TESTS COMPLETED ---")
