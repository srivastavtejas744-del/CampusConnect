# CampusConnect (Fixed Admin + Student Roles)

## Setup
1. Extract this ZIP.
2. Open the extracted `CampusConnect_Fixed` folder in VS Code.
3. Open a terminal in the same folder as `package.json`.
4. Run `npm install`.
5. Copy `.env.example` to a new file named `.env`.
6. Put your MongoDB Atlas URI, a long random JWT secret, and your admin email/password in `.env`.
7. Run `npm run dev`.
8. Open https://campusconnect-e8t5.onrender.com/

## Important admin behavior
On every successful database startup, the app upserts the configured `ADMIN_EMAIL` as an admin and updates its password to the configured `ADMIN_PASSWORD`. This fixes the case where that email was previously registered as a student. Use the exact values from `.env` to log in as admin.

The configured admin email is reserved; it cannot be used through student sign-up.

## Environment variables
- `MONGO_URI`: MongoDB Atlas connection URI. Keep it private.
- `JWT_SECRET`: long random secret.
- `ADMIN_EMAIL`: admin login email.
- `ADMIN_PASSWORD`: admin login password.
- `PORT`: defaults to 5000.

Do not upload `.env` or share your Atlas password. `.gitignore` excludes `.env`.
