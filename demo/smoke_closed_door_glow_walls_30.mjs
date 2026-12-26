// Run the closed-door optical witnesses for 30 cm walls in their own browser.
process.argv.push('--walls-30');
await import('./smoke_closed_door_glow.mjs');
