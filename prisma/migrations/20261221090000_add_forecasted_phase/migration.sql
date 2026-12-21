-- New deal stage between "Contract sent" and "Closed won".
-- BEFORE keeps the database's own enum order in line with the pipeline order
-- (the app orders by OPPORTUNITY_PHASES in src/lib/types.ts, not by this).
ALTER TYPE "OpportunityPhase" ADD VALUE 'FORECASTED' BEFORE 'CLOSED_WON';
