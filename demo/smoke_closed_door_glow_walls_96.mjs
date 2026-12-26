// Run the closed-door optical witnesses for 96 cm walls in their own browser.
process.argv.push('--walls-96');
await import('./smoke_closed_door_glow.mjs');
