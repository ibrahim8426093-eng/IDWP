
# IDWP Python API

This is a separate Python backend for IDWP.

The existing website and Node.js API files should remain unchanged
until the Python backend has been deployed and tested.

## Folder

python-backend/
  main.py
  requirements.txt
  README.md

## Deployment

Create a separate Python web service using this repository.

Root Directory:
python-backend

Install Command:
pip install -r requirements.txt

Start Command:
uvicorn main:app --host 0.0.0.0 --port $PORT

## Environment Variable

Add the following environment variable in your hosting provider:

FIREBASE_SERVICE_ACCOUNT_JSON

Value:
Your Firebase Admin service-account JSON.

Never publish this secret in GitHub or your HTML.

## Available API Routes

GET /health

GET /packages

GET /auth/check

GET /user/profile

## Important

Payment activation, referral commissions, and withdrawal
are not yet migrated to this Python backend.

Keep the existing Node.js APIs running until the new
backend has been tested.
