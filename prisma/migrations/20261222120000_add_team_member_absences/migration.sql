-- AlterTable: vacation / leave periods per person (list of { id, from, to, label? }), used for capacity only
ALTER TABLE "TeamMember" ADD COLUMN "absences" JSONB NOT NULL DEFAULT '[]';
