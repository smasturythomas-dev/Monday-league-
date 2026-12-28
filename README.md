# Monday League — Registration App

Mobile-first React + TypeScript + Vite registration page connected to Supabase.

## Setup
1. Install Node.js 20.19+ (or 22.12+).
2. Copy `.env.example` to `.env`.
3. Put the project's publishable key in `VITE_SUPABASE_PUBLISHABLE_KEY`. Never use a service-role or secret key in this frontend.
4. Run `npm install` then `npm run dev`.

## Build
`npm run build`

## Current scope
- Reads the first season and its roster from Supabase.
- Public registration using nickname and fixed position (ST/MF/DF/GK).
- Live roster refresh using Supabase Realtime.
- Displays registration count and remaining spots.
- Shows duplicate nickname and full-season errors.

The database trigger enforces the 14-player cap and case-insensitive nickname uniqueness.