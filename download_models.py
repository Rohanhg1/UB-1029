import urllib.request
import os

# Switched to original repo weights
MODELS_URL = "https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/"
DEST_DIR = "frontend/public/models"

files = [
    "tiny_face_detector_model-weights_manifest.json",
    "tiny_face_detector_model-shard1",
    "face_landmark_68_model-weights_manifest.json",
    "face_landmark_68_model-shard1",
    "face_recognition_model-weights_manifest.json",
    "face_recognition_model-shard1",
    "face_recognition_model-shard2"
]

def download_file(filename):
    url = MODELS_URL + filename
    dest = os.path.join(DEST_DIR, filename)
    print(f"Downloading {filename}...")
    try:
        urllib.request.urlretrieve(url, dest)
        print(f"Saved to {dest}")
    except Exception as e:
        print(f"Failed to download {filename}: {e}")

if __name__ == "__main__":
    if not os.path.exists(DEST_DIR):
        os.makedirs(DEST_DIR)
    
    for f in files:
        download_file(f)
