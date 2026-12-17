// The prompts the "Claude" tab hands to Claude, plus the code that bundles
// the ticked ones with the estimation data (see claudeExport.ts). They are
// written in Dutch (the team's working language) with the OUTPUT language as
// a placeholder, so one prompt serves a Dutch and an English client alike.
//
// Placeholders, filled in by renderClaudePrompts: {{taal}} (output language),
// {{klant}}, {{project}}. Users may edit a prompt in the panel - the edit is
// saved with the estimation (EstimationState.claudePrompts.overrides) and
// "reset" falls back to the text here.
//
// They point at the Elixir skills (brand foundation, document branding,
// proposal writer, sales deck) "als beschikbaar": the skills own the house
// style and the fixed proposal structure, so the prompt doesn't duplicate -
// and can't drift from - them.

import type { Locale, LocalizedString } from "./types";

export type ClaudePromptId = "sow" | "proposal_doc" | "proposal_slides";

export interface ClaudePromptDef {
  id: ClaudePromptId;
  title: LocalizedString;
  description: LocalizedString;
  defaultText: string;
}

const COMMON_RULES = `Werkregels (gelden voor alles wat je schrijft):
- Gebruik uitsluitend de feiten uit de estimation-gegevens onderaan en uit wat ik je verder aanlever (meetingnotities, documenten van de klant). Verzin niets: geen klantcitaten, referenties, data, bedragen of afspraken die er niet staan.
- Kopieer uren, aantallen en bedragen exact zoals ze in de gegevens staan; reken niets om en tel niets opnieuw op. Als iets niet optelt, meld dat in plaats van het recht te praten.
- Wat ontbreekt of onzeker is, markeer je in de tekst als [TE BEVESTIGEN] en verzamel je als lijst "Open punten" aan het eind. Stel vooraf maximaal 5 vragen, en alleen als je zonder het antwoord niet verder kunt.
- Schrijfstijl: concreet en zonder opsmuk. Zeg wat er gebeurt, wat er wordt opgeleverd en waar het landt. Elixir zijn RevOps Engineers, geen generieke consultants. Geen holle woorden als "holistisch", "diepgaand" of "strategische sessie".
- Een sessie of interview is all-inclusive: voorbereiding, de sessie zelf en de uitwerking/wrap-up zitten in de uren. Beschrijf het zo, zonder voorbereiding en wrap-up als losse posten op te voeren.
- Volg de huisstijl en tone of voice van Elixir Solutions. Gebruik, als ze beschikbaar zijn, de skills elixir-brand-foundation (positionering, tone of voice) en elixir-document-branding (opmaak). Zijn ze niet beschikbaar, houd dan een zakelijke, nuchtere toon aan.`;

export const CLAUDE_PROMPTS: ClaudePromptDef[] = [
  {
    id: "sow",
    title: { en: "Statement of Work (SOW)", nl: "Statement of Work (SOW)" },
    description: {
      en: "Contract-ready scope document: scope, deliverables, team, planning, assumptions, investment.",
      nl: "Contractklaar scopedocument: scope, op te leveren resultaten, team, planning, uitgangspunten en investering.",
    },
    defaultText: `Schrijf de Statement of Work (SOW) van Elixir Solutions voor {{klant}}{{project}}, in het {{taal}}. De SOW moet na akkoord van de klant als contractuele scope kunnen dienen, dus wees precies over wat wel en niet is inbegrepen.

Gebruik, als beschikbaar, de skill elixir-document-branding voor de opmaak (Word-document, huisstijl) en elixir-proposal-assumptions voor de uitgangspunten.

Opbouw:
1. Doel en context - waarom dit project, in twee tot vier zinnen, op basis van de aangeleverde klantinformatie.
2. Scope - per workstream: wat wordt gedaan en wat het oplevert. Neem de onderdelen en beschrijvingen uit de estimation over; groepeer sessies/interviews all-inclusive.
3. Buiten scope - wat nadrukkelijk niet inbegrepen is. Leid dit af uit wat in de estimation niet voorkomt; zet twijfelgevallen als [TE BEVESTIGEN].
4. Aanpak en planning - fasering en mijlpalen. Gebruik de geplande data uit de estimation; staan er geen data, geef dan geen datums maar de volgorde en doorlooptijd, en markeer als [TE BEVESTIGEN].
5. Team en rollen - de rollen en personen van Elixir uit de estimation, plus wat Elixir van de klant verwacht (beschikbaarheid, aanleveren van data, besluitvorming). Noem alleen rollen en personen die in de gegevens staan.
6. Uitgangspunten en aannames - onder meer het aantal sessies/interviews en personen waarop de uren zijn gebaseerd, en dat de uren inclusief voorbereiding en wrap-up zijn.
7. Investering - een tabel per workstream met uren en bedrag, projectmanagement, eventuele abonnementen, en het totaal. Gebruik de bedragen exact. Vermeld niet of het vaste prijs of nacalculatie is tenzij dat uit de aangeleverde informatie blijkt; anders [TE BEVESTIGEN].
8. Acceptatie en wijzigingen - hoe oplevering wordt geaccepteerd en hoe meerwerk wordt afgehandeld. Gebruik de standaardvoorwaarden van Elixir als die beschikbaar zijn (skill elixir-proposal-terms); verzin geen voorwaarden.

${COMMON_RULES}

Lever het document op als bruikbare eerste versie, gevolgd door de lijst "Open punten".`,
  },
  {
    id: "proposal_doc",
    title: { en: "Proposal (Google Doc)", nl: "Proposal (Google Doc)" },
    description: {
      en: "Client-facing proposal as a Google Doc: vision, challenges, solution, approach, planning, investment.",
      nl: "Klantgericht voorstel als Google Doc: visie, uitdagingen, oplossing, aanpak, planning en investering.",
    },
    defaultText: `Werk de eerste indicatie voor {{klant}}{{project}} uit tot een professioneel proposal in het {{taal}}, als Google Doc. De klant moet kunnen lezen wat er in het voorstel zit en kunnen zeggen: dit is een goede basis om een Statement of Work op te stellen.

Gebruik, als beschikbaar, de skill elixir-proposal-writer voor de vaste volgorde en de blokken (The vision, Business challenges, How do we solve this, Why are we different, Customer success stories, aangevuld met de optionele blokken die passen bij deze scope, zoals aanpak en planning, projectmanagement, uitgangspunten en voorwaarden). Gebruik de huisstijl uit elixir-brand-foundation en elixir-document-branding.

Wat uit de estimation moet terugkomen:
- Aanpak per workstream: wat de klant krijgt, in klanttaal. Sessies/interviews all-inclusive, met de beschrijving uit de estimation.
- Planning: de geplande sessies en interviews per datum, als overzichtelijke tabel of kalenderachtig overzicht. Noem de verantwoordelijke Elixir-persoon of -rol per sessie als die in de gegevens staat.
- Investering: per workstream uren en bedrag, projectmanagement, abonnementen en totaal, exact zoals in de gegevens. Zeg erbij dat de uren inclusief voorbereiding, sessietijd en wrap-up zijn.
- Business challenges en de visie: alleen op basis van wat ik je aanlever (meetingnotities, documenten van de klant). Heb je die niet, stel dan een korte vraag of laat die blokken als [TE BEVESTIGEN] staan - schrijf geen aannames als feit op.

Maak het document met de Google Docs/Drive-koppeling of de skill google-workspace als die beschikbaar is en geef me de link. Is dat niet beschikbaar, lever dan nette Markdown met kopjes en tabellen die ik direct in een Google Doc kan plakken.

${COMMON_RULES}

Sluit af met de lijst "Open punten".`,
  },
  {
    id: "proposal_slides",
    title: { en: "Proposal slides (Elixir Slides)", nl: "Proposal slides (Elixir Slides)" },
    description: {
      en: "Slide deck for the client in the Elixir design, built in Claude Design.",
      nl: "Presentatie voor de klant in de Elixir-opmaak, op te bouwen in Claude Design.",
    },
    defaultText: `Maak een presentatie van de eerste indicatie voor {{klant}}{{project}}, in het {{taal}}, met de Elixir Slides die ik in Claude Design heb staan (Elixir-designsysteem). Het doel: de klant snel laten zien wat er in het voorstel zit, op een professionele manier, als basis voor een Statement of Work.

Gebruik, als beschikbaar, de skill elixir-sales-deck en de huisstijl uit elixir-brand-foundation. Bouw de slides in Claude Design met het Elixir-designsysteem; kun je Claude Design niet bereiken, lever dan per slide titel, inhoud en sprekersnotities zodat ik ze zelf kan overnemen.

Voorgestelde opbouw (10 tot 14 slides; laat weg wat niet past):
1. Titel
2. Onze visie op jullie project
3. Uitdagingen die we hoorden - alleen op basis van aangeleverde klantinformatie; anders [TE BEVESTIGEN]
4. Onze aanpak in grote lijnen - de workstreams op een rij
5. Per workstream (een slide elk, of samengevoegd bij kleine): wat jullie krijgen. Sessies/interviews all-inclusive.
6. Wat zit er in een sessie - voorbereiding, sessie en uitwerking, zodat duidelijk is dat de uren all-inclusive zijn
7. Planning - de geplande sessies en interviews per datum, als kalender- of tijdlijnoverzicht, met de Elixir-persoon of -rol erbij als die bekend is
8. Het team - rollen en personen van Elixir
9. Investering - uren en bedrag per workstream, projectmanagement, abonnementen en totaal, exact zoals in de gegevens
10. Uitgangspunten
11. Vervolgstappen - van akkoord op dit voorstel naar Statement of Work en start

Slide-regels: een boodschap per slide, een actietitel die de conclusie zegt (geen onderwerpkopje), liever 3 tot 5 korte punten dan lappen tekst, cijfers groot en leesbaar. Neem uren en bedragen exact over.

${COMMON_RULES}

Sluit af met de lijst "Open punten".`,
  },
];

export interface ClaudePromptsState {
  /** Which prompts are ticked for the next hand-off. Missing key = not ticked. */
  selected: Partial<Record<ClaudePromptId, boolean>>;
  /** The user's own edit of a prompt's text. Missing = the default above. */
  overrides?: Partial<Record<ClaudePromptId, string>>;
}

export function promptText(state: ClaudePromptsState | undefined, def: ClaudePromptDef): string {
  const override = state?.overrides?.[def.id];
  return override !== undefined && override.trim() !== "" ? override : def.defaultText;
}

function fill(text: string, vars: { klant: string; project: string; taal: string }): string {
  return text
    .replaceAll("{{klant}}", vars.klant)
    .replaceAll("{{project}}", vars.project)
    .replaceAll("{{taal}}", vars.taal);
}

/**
 * The text to hand to Claude: each ticked prompt as its own numbered
 * assignment, then the estimation data once. Returns "" when nothing is ticked.
 */
export function renderClaudePrompts(
  state: ClaudePromptsState | undefined,
  context: string,
  info: { clientName: string; projectName: string; locale: Locale }
): string {
  const chosen = CLAUDE_PROMPTS.filter((p) => state?.selected?.[p.id]);
  if (chosen.length === 0) return "";
  const vars = {
    klant: info.clientName.trim() || "de klant",
    project: info.projectName.trim() ? ` (project: ${info.projectName.trim()})` : "",
    taal: info.locale === "nl" ? "Nederlands" : "Engels",
  };
  const parts: string[] = [];
  if (chosen.length > 1) {
    parts.push(`Ik heb ${chosen.length} opdrachten voor je. Voer ze na elkaar uit en lever per opdracht een apart resultaat. Alle opdrachten gebruiken dezelfde estimation-gegevens onderaan.`);
  }
  chosen.forEach((p, i) => {
    const heading = chosen.length > 1 ? `# Opdracht ${i + 1}: ${p.title.nl}` : `# ${p.title.nl}`;
    parts.push(`${heading}\n\n${fill(promptText(state, p), vars)}`);
  });
  parts.push(`# Gegevens\n\n${context.trim()}`);
  return parts.join("\n\n---\n\n") + "\n";
}
