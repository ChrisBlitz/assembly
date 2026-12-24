// STAND-IN for Supabase's built-in embedding model (it only exists inside Supabase's Edge Runtime).
// Returns a fixed non-zero 384-number vector so the function's own logic and the database code can run.
globalThis.Supabase = { ai: { Session: class { async run() { return new Array(384).fill(0.05); } } } };
