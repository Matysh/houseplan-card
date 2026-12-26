"""Decoders needed only by plans and archives of earlier releases (#1864).

Nothing in ordinary operation imports this package at module level. A current
plan is recognised by ``core.plan_format`` and never reaches a decoder here.
The complete list of entrances is pinned by tests_backend/test_historical_boundary.py;
the order of the steps and the proven upgrade routes are described in
docs/CONFIG-COMPATIBILITY.md#historical-plans-1864.

These modules are pure: they return a detached current pair and never write.
Locks, the durable intent and the original snapshot stay with the caller.
"""
