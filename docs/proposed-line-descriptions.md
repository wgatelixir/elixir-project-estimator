# Voorstel: omschrijvingen per activiteit (EN + NL)

**Status: voorstel ter goedkeuring - nog NIET in de estimator.** Na akkoord
(en jouw correcties) gaan de teksten als `comment` op de regels in
`src/lib/templates.ts`, en komen ze via `refreshTemplateComments` ook in
opgeslagen estimations (alleen waar de regel nog de oude template-tekst heeft).

Bron voor de lijn: jouw twee voorbeelden (Sales-interview en Data/IT-interview)
en de Topicus-SOW (18 december 2026). Datamigratie heb ik niet herschreven, zie
onderaan.

## Schrijfregels waar ik op gestuurd heb

1. **Patroon**: *wat gebeurt er, met wie, over wat* + *waar de uitkomst voor
   dient of wat het oplevert*. Zoals jouw voorbeelden en de "Resultaat: ..."-zinnen
   in de Topicus-SOW.
2. **Het doel is begrip en vertaling**: sessies en interviews zijn bedoeld om de
   klant en het proces te doorgronden, zodat het solution design klopt en we het
   daarna in HubSpot kunnen bouwen. Daarom niet "interview + write-up".
3. **Klantgericht**: geen interne woorden als "Miro & Deck", "Setup" of "write-up".
4. **De omschrijving staat op de sessie/het interview, niet op de voorbereiding en
   wrap-up.** De Proposal Summary toont die al als één all-inclusive regel (alle
   gekoppelde regels worden in de rij van de sessie samengevoegd, inclusief hun
   comment). Zou ik ook de voorbereiding een tekst geven, dan krijgt de klant
   drie zinnen onder één regel. Gekoppelde regels (Preparation, Wrap-up en de
   Setup-regels die een sessie uitwerken) krijgen dus **geen** tekst; de huidige
   V3-teksten daarop ("Prep Miro & Deck", "Present your setup preparation, ...")
   vervallen daarmee. Wil je ze toch een eigen tekst, zeg het.
5. Eén zin waar het kan, twee als er een resultaat bij hoort. De workshops van
   Sales en Service (proces-, rechten- en dashboardworkshops) noemen ook dat de
   properties, views, lijsten en workflows worden doorgelopen, zodat de Setup-regels
   die daarna kunnen uitwerken (toegevoegd op verzoek, 2026-12-22). Die teksten zijn
   daardoor langer dan twee zinnen - bewust.

## Aannames en vragen die ik niet zelf kon beantwoorden

- **CMS en DealHub hebben in V3 geen Content-tekst.** Die omschrijvingen zijn
  afgeleid van alleen de regelnamen en dus het meest onzeker (markering `?`).
- **Service Workshop 1-4 hebben generieke namen.** De inhoud komt uit V3
  (workshop 3 heet daar "account and activity management", vermoedelijk
  overgenomen uit Sales). Wil je de topics hernoemen (bijv. "Ticket Management
  Workshop")? Dat is een aparte wijziging.
- **Marketing "Key User Training" / "Admin User Training"** zijn losse
  Preparation-regels (4u) zonder eigen trainingssessie. Ik beschrijf ze als
  voorbereiding van de training die in de Technical Setup & Asset Training
  valt; klopt dat?
- **Hypercare**: ik noem geen duur. In de Topicus-SOW staat een maximum van
  [4] weken; dat is een afspraak per klant, geen standaard.
- **Train-the-trainer** staat in de Key User Training omdat het bij Topicus zo is
  afgesproken. Is dat voor alle klanten de standaard?
- **Reverse demo** zit in jouw Data/IT-tekst niet, terwijl het topic "Data/IT
  Interview - Reverse demo" heet. Ik heb jouw tekst gevolgd; mogelijke toevoeging
  staat bij de regel.

---

## 1. Assessment & Scoping (`business_assessment`)

| Activiteit | English | Nederlands |
|---|---|---|
| Strategy Interview | Interview with management about the company's strategy and goals. The input is used for the solution design and to align the scope with those goals. | Interview met het management over de strategie en doelstellingen van het bedrijf. De input wordt gebruikt voor het solution design en om de scope af te stemmen op die doelstellingen. |
| Marketing Interview | Interview with marketing about the current marketing and lead generation process, campaigns and tooling. The input is used for the solution design of the marketing process. | Interview met marketing over het huidige marketing- en leadgeneratieproces, de campagnes en de tooling. De input wordt gebruikt voor het solution design van het marketingproces. |
| Sales Interview | Interview with sales management about the current sales process. The input is used for the solution design of the sales process. | Interview met salesmanagement over het huidige salesproces. De input wordt gebruikt voor het solution design van het salesproces. |
| Service Interview | Interview with service management about the current customer service and ticket process. The input is used for the solution design of the service process. | Interview met servicemanagement over het huidige klantenservice- en ticketproces. De input wordt gebruikt voor het solution design van het serviceproces. |
| Data/IT Interview - Reverse demo | Interview on data management and where data lives in current systems. The input is used for advice on data migration and potential integration of systems. *(Optional addition: "...in which the client shows the systems in use (reverse demo).")* | Interview over datamanagement en waar data zich bevindt in de huidige systemen. De input wordt gebruikt voor advies over datamigratie en mogelijke integratie van systemen. *(Optionele toevoeging: "...waarin de klant de gebruikte systemen laat zien (reverse demo).")* |
| Fit Gap Analysis & Solution Design | Session with all decision makers to compare the findings from the interviews with HubSpot's standard functionality and to agree on the solution design: what fits as is, what is adapted and what stays out of scope. | Sessie met alle beslissers om de bevindingen uit de interviews te toetsen aan de standaard HubSpot-functionaliteit en het solution design vast te stellen: wat past zoals het is, wat wordt aangepast en wat buiten scope blijft. |

Zonder tekst (zitten in de rij hierboven): de vijf Preparation-regels, de vijf
Wrap-up-regels en de Fit Gap Setup-regel.

## 2. Technical Assessment (`technical_assessment`)

| Activiteit | English | Nederlands |
|---|---|---|
| Understanding situation & processes | Session on the existing applications, process steps and integrations (now and in the future) and how they relate to HubSpot. Result: a high-level solution architecture. | Sessie over de bestaande applicaties, processtappen en integraties (nu en in de toekomst) en hoe die zich verhouden tot HubSpot. Resultaat: een high-level solution architecture. |
| Best-practice integration flow | Session presenting the best-practice integration flow and discussing where the client's situation deviates. The input is used to adapt the flow. | Sessie waarin de best-practice integratieflow wordt gepresenteerd en besproken waar de situatie van de klant afwijkt. De input wordt gebruikt om de flow aan te passen. |
| Adapted integration flow | Session on the adapted integration flow: the current and desired process and data flow, including whether a standard connector is enough or extra logic is needed. Result: an integration flow per integration. | Sessie over de aangepaste integratieflow: de huidige en gewenste proces- en gegevensstroom, inclusief de toets of een standaardkoppeling volstaat of extra logica nodig is. Resultaat: een integratieflow per integratie. |
| Data mapping I | First session on the data mapping: which objects and fields are exchanged between the systems and with which filters. The input is used to draft the data mapping per integration. | Eerste sessie over de datamapping: welke objecten en velden tussen de systemen worden uitgewisseld en met welke filters. De input wordt gebruikt om de datamapping per integratie op te stellen. |
| Data mapping II | Second session to review and finalise the data mapping, including volumes and exceptions. Result: an agreed data mapping per integration. | Tweede sessie om de datamapping door te nemen en af te ronden, inclusief volumes en uitzonderingen. Resultaat: een afgestemde datamapping per integratie. |
| Functional Requirements | Session to review the functional requirements per integration: filtering, rules, triggers and other logic. The input is used for the functional design document. | Sessie om de functionele requirements per integratie door te nemen: filtering, regels, triggers en overige logica. De input wordt gebruikt voor het functional design document. |
| Functional Requirements Document | Functional design document with the functional requirements per integration (filtering, rules, triggers and other logic), reviewed with the client. Basis for the estimate of the build. | Functional design document met de functionele requirements per integratie (filtering, regels, triggers en overige logica), getoetst met de klant. Basis voor de begroting van de bouw. |

Zonder tekst: de gekoppelde Setup-/Preparation-regels van Understanding
situation, Best-practice flow, Adapted flow en Data mapping I.

## 3. Data Migration (`data_migration`)

**Ongewijzigd laten.** Deze 16 teksten zijn op 2026-11-02 al op jouw verzoek
herschreven (concrete stappen en uitkomsten, EN + NL) en passen in dezelfde lijn
als hierboven. Ze zijn langer dan één zin; dat was destijds de bedoeling. De
Preparation-regel (`data_migration-7`) heeft nu nog een eigen tekst
("Miro-board en deck voorbereiden ..."); die zou volgens regel 4 vervallen.
Zeg het als je ook Data Migration in de korte stijl wilt.

## 4. Sales Implementation (`sales_implementation`)

| Activiteit | English | Nederlands |
|---|---|---|
| Sales Kick-off Workshop | Introduction to the project, the approach and the upcoming sessions, including a reverse demo in which the client shows how sales works today. Result: a shared view of planning, approach and expectations. | Kennismaking met het project, de aanpak en de komende sessies, inclusief een reverse demo waarin de klant laat zien hoe sales nu werkt. Resultaat: een gedeeld beeld van planning, aanpak en verwachtingen. |
| Lead Management Workshop | Workshop on the full sales process and the current (as-is) lead management, the entry point of the process. The properties, views, lists and workflows needed are walked through so they can be built in the setup. Result: the to-be lead management process for HubSpot. | Workshop over het totale salesproces en het huidige (as-is) leadmanagement, het startpunt van het proces. De benodigde properties, views, lijsten en workflows worden doorgelopen, zodat ze in de setup kunnen worden uitgewerkt. Resultaat: het to-be leadmanagementproces voor HubSpot. |
| Deal Management Workshop | Workshop on the current deal management and how it should work in HubSpot. The pipeline and the properties, views, lists and workflows needed are walked through so they can be built in the setup. Result: the to-be deal process and pipeline. | Workshop over het huidige dealmanagement en hoe dat in HubSpot moet werken. De pipeline en de benodigde properties, views, lijsten en workflows worden doorgelopen, zodat ze in de setup kunnen worden uitgewerkt. Resultaat: het to-be dealproces en de pipeline. |
| Account & Activity Management Workshop | Workshop on the current account and activity management. The properties, views, lists and workflows needed are walked through so they can be built in the setup. Result: the to-be process and way of working for accounts, contacts and activities. | Workshop over het huidige account- en activiteitenmanagement. De benodigde properties, views, lijsten en workflows worden doorgelopen, zodat ze in de setup kunnen worden uitgewerkt. Resultaat: het to-be proces en de werkwijze voor accounts, contacten en activiteiten. |
| Permissions, Dashboards & Reporting Workshop | Workshop on who sees and edits what (users, teams, permissions) and on the dashboards and reports sales needs. The properties, views, lists and workflows these depend on are walked through so they can be built in the setup. Result: the permission structure and report requirements for the build. | Workshop over wie wat ziet en mag aanpassen (gebruikers, teams, rechten) en over de dashboards en rapportages die sales nodig heeft. De properties, views, lijsten en workflows waar deze van afhangen worden doorgelopen, zodat ze in de setup kunnen worden uitgewerkt. Resultaat: de rechtenstructuur en de rapportagebehoeften voor de inrichting. |
| Sales Validation Session 1 | Session in which the configured setup is shown to the client and validated against the agreed solution design. Questions are clarified and feedback is collected. | Sessie waarin de ingerichte omgeving aan de klant wordt getoond en getoetst aan het afgesproken solution design. Vragen worden opgehelderd en feedback wordt opgehaald. |
| Sales Validation Session 2 | Second validation round: the setup, after processing the feedback of the first round, is shown and validated. Remaining points are resolved before the training. | Tweede validatieronde: de omgeving wordt na verwerking van de feedback uit de eerste ronde getoond en getoetst. Resterende punten worden opgelost vóór de training. |
| Key User Training | Training for key users on daily use of HubSpot: records, pipelines, views, reports and the agreed way of working. Key users can then guide their colleagues. | Training voor key users in het dagelijks gebruik van HubSpot: records, pipelines, views, rapportages en de afgesproken werkwijze. Key users kunnen daarna hun collega's wegwijs maken. |
| Admin User Training | Training for admins on users, teams and permissions, properties, workflows, data quality and change management. | Training voor admins over gebruikers, teams en rechten, properties, workflows, datakwaliteit en wijzigingsbeheer. |
| Final Checkin Session (before Go-Live) | Walk-through of the setup with the project team before go-live. Key users validate the setup; open points are resolved before the go-live decision. | Doorloop van de inrichting met het projectteam vóór go-live. Key users valideren de inrichting; open punten worden opgelost vóór het go-live-besluit. |
| Companies | Configuration of the Companies object in HubSpot according to the solution design: properties, views, lists and workflows. | Inrichting van het object Bedrijven (Companies) in HubSpot volgens het solution design: properties, views, lijsten en workflows. |
| Contacts | Configuration of the Contacts object in HubSpot according to the solution design: properties, views, lists and workflows. | Inrichting van het object Contacten in HubSpot volgens het solution design: properties, views, lijsten en workflows. |
| Leads | Configuration of the Leads object in HubSpot according to the solution design: properties, views, lists and workflows. | Inrichting van het object Leads in HubSpot volgens het solution design: properties, views, lijsten en workflows. |
| Deals | Configuration of the Deals object in HubSpot according to the solution design: pipeline and stages, properties, views, lists and workflows. | Inrichting van het object Deals in HubSpot volgens het solution design: pipeline en fases, properties, views, lijsten en workflows. |
| Quotes | Configuration of quotes in HubSpot according to the solution design: quote templates, properties and the related workflows. | Inrichting van offertes (Quotes) in HubSpot volgens het solution design: offertetemplates, properties en bijbehorende workflows. |
| Dashboards & reports | Build of the dashboards and reports agreed in the workshops. | Opbouw van de dashboards en rapporten die in de workshops zijn afgesproken. |
| Users, Teams & Permission sets | Set-up of users, teams and permission sets as agreed in the permissions workshop. | Inrichting van gebruikers, teams en rechtensets zoals afgesproken in de rechtenworkshop. |
| Go-Live Deploy & Hypercare | Go-live of the configuration, followed by hypercare: solving start-up issues, following usage and data quality, small adjustments and handover to the key users. | Go-live van de inrichting, gevolgd door hypercare: aanloopproblemen oplossen, gebruik en datakwaliteit volgen, kleine aanpassingen en overdracht aan de key users. |

Zonder tekst: de zeven Preparation-regels (kick-off, workshops 1-4, key user en
admin training).

## 5. Service Implementation (`service_implementation`)

| Activiteit | English | Nederlands |
|---|---|---|
| Service Kick-off Workshop | Introduction to the project, the approach and the upcoming sessions, including a reverse demo in which the client shows how service works today. Result: a shared view of planning, approach and expectations. | Kennismaking met het project, de aanpak en de komende sessies, inclusief een reverse demo waarin de klant laat zien hoe service nu werkt. Resultaat: een gedeeld beeld van planning, aanpak en verwachtingen. |
| Service Workshop 1 | Workshop on the full service process and the current (as-is) service management, the entry point of the process, with an introduction to tickets. The properties, views, lists and workflows needed are walked through so they can be built in the setup. Result: the to-be service process for HubSpot. | Workshop over het totale serviceproces en het huidige (as-is) servicemanagement, het startpunt van het proces, met een introductie van tickets. De benodigde properties, views, lijsten en workflows worden doorgelopen, zodat ze in de setup kunnen worden uitgewerkt. Resultaat: het to-be serviceproces voor HubSpot. |
| Service Workshop 2 | Workshop on the current ticket management and the knowledge base. The ticket pipeline and the properties, views, lists and workflows needed are walked through so they can be built in the setup. Result: the to-be ticket process and the approach for the knowledge base. | Workshop over het huidige ticketmanagement en de kennisbank. De ticketpipeline en de benodigde properties, views, lijsten en workflows worden doorgelopen, zodat ze in de setup kunnen worden uitgewerkt. Resultaat: het to-be ticketproces en de aanpak voor de kennisbank. |
| Service Workshop 3 `?` | Workshop on the current account and activity management within service. The properties, views, lists and workflows needed are walked through so they can be built in the setup. Result: the to-be process and way of working. | Workshop over het huidige account- en activiteitenmanagement binnen service. De benodigde properties, views, lijsten en workflows worden doorgelopen, zodat ze in de setup kunnen worden uitgewerkt. Resultaat: het to-be proces en de werkwijze. |
| Service Workshop 4 | Workshop on who sees and edits what (users, teams, permissions) and on the dashboards and reports service needs. The properties, views, lists and workflows these depend on are walked through so they can be built in the setup. Result: the permission structure and report requirements for the build. | Workshop over wie wat ziet en mag aanpassen (gebruikers, teams, rechten) en over de dashboards en rapportages die service nodig heeft. De properties, views, lijsten en workflows waar deze van afhangen worden doorgelopen, zodat ze in de setup kunnen worden uitgewerkt. Resultaat: de rechtenstructuur en de rapportagebehoeften voor de inrichting. |
| Service Validation Session 1 | Session in which the configured setup is shown to the client and validated against the agreed solution design. Questions are clarified and feedback is collected. | Sessie waarin de ingerichte omgeving aan de klant wordt getoond en getoetst aan het afgesproken solution design. Vragen worden opgehelderd en feedback wordt opgehaald. |
| Service Validation Session 2 | Second validation round: the setup, after processing the feedback of the first round, is shown and validated. Remaining points are resolved before the training. | Tweede validatieronde: de omgeving wordt na verwerking van de feedback uit de eerste ronde getoond en getoetst. Resterende punten worden opgelost vóór de training. |
| Key User Training | Training for key users on daily use of HubSpot Service Hub: tickets, pipelines, views, reports and the agreed way of working. Key users can then guide their colleagues. | Training voor key users in het dagelijks gebruik van HubSpot Service Hub: tickets, pipelines, views, rapportages en de afgesproken werkwijze. Key users kunnen daarna hun collega's wegwijs maken. |
| Admin User Training | Training for admins on users, teams and permissions, properties, workflows, data quality and change management. | Training voor admins over gebruikers, teams en rechten, properties, workflows, datakwaliteit en wijzigingsbeheer. |
| Final Checkin Session (before Go-Live) | Walk-through of the setup with the project team before go-live. Key users validate the setup; open points are resolved before the go-live decision. | Doorloop van de inrichting met het projectteam vóór go-live. Key users valideren de inrichting; open punten worden opgelost vóór het go-live-besluit. |
| Companies | Configuration of the Companies object in HubSpot according to the solution design: properties, views, lists and workflows. | Inrichting van het object Bedrijven (Companies) in HubSpot volgens het solution design: properties, views, lijsten en workflows. |
| Contacts | Configuration of the Contacts object in HubSpot according to the solution design: properties, views, lists and workflows. | Inrichting van het object Contacten in HubSpot volgens het solution design: properties, views, lijsten en workflows. |
| Tickets | Configuration of tickets in HubSpot according to the solution design: ticket pipeline and statuses, properties, views, routing and workflows. | Inrichting van tickets in HubSpot volgens het solution design: ticketpipeline en statussen, properties, views, routering en workflows. |
| Customer portal | Set-up of the customer portal where customers can submit and follow their tickets. | Inrichting van het klantportaal waarin klanten hun tickets kunnen indienen en volgen. |
| Knowledge base | Set-up of the knowledge base: structure, templates and the first articles as agreed in the workshop. | Inrichting van de kennisbank: structuur, templates en de eerste artikelen zoals afgesproken in de workshop. |
| Surveys | Set-up of the customer feedback surveys (e.g. CSAT, NPS) and the moment they are sent. | Inrichting van de klantfeedbackonderzoeken (bijv. CSAT, NPS) en het moment waarop ze worden verstuurd. |
| Dashboards & reports | Build of the dashboards and reports agreed in the workshops. | Opbouw van de dashboards en rapporten die in de workshops zijn afgesproken. |
| Users, Teams & Permission sets | Set-up of users, teams and permission sets as agreed in the permissions workshop. | Inrichting van gebruikers, teams en rechtensets zoals afgesproken in de rechtenworkshop. |
| Go-Live Deploy & Hypercare | Go-live of the configuration, followed by hypercare: solving start-up issues, following usage and data quality, small adjustments and handover to the key users. | Go-live van de inrichting, gevolgd door hypercare: aanloopproblemen oplossen, gebruik en datakwaliteit volgen, kleine aanpassingen en overdracht aan de key users. |

`?` Service Workshop 3: V3 zegt "account and activity management" (letterlijk
dezelfde tekst als Sales). Klopt dat voor Service, of is dit de sessie voor het
klantportaal / SLA's?
"Knowledge base: de eerste artikelen" is mijn aanname; zit de content-aanlevering
bij de klant? Zonder tekst: de zeven Preparation-regels.

## 6. Marketing Implementation (`marketing_implementation`)

| Activiteit | English | Nederlands |
|---|---|---|
| Marketing Kick-off Session | Introduction to the project, the approach and the upcoming sessions, including a reverse demo in which the client shows how marketing works today. Result: a shared view of planning, approach and expectations. | Kennismaking met het project, de aanpak en de komende sessies, inclusief een reverse demo waarin de klant laat zien hoe marketing nu werkt. Resultaat: een gedeeld beeld van planning, aanpak en verwachtingen. |
| Campaign Flow & Buyer's Journey Workshop | Workshop on the buyer's journey and the campaign flow from first contact to qualified lead. Result: the campaign flow to set up in HubSpot. | Workshop over de buyer's journey en de campagneflow van eerste contact tot gekwalificeerde lead. Resultaat: de campagneflow die in HubSpot wordt ingericht. |
| GDPR & Marketing Contacts Workshop | Workshop on consent, subscription types, cookie banner, double opt-in and marketing contacts. Result: the agreed GDPR approach for the setup. | Workshop over toestemming (consent), subscription types, cookiebanner, double opt-in en marketingcontacten. Resultaat: de afgesproken GDPR-aanpak voor de inrichting. |
| Lead Qualification & Scoring Workshop | Workshop on when a lead is qualified: criteria, lead scoring and the handover to sales. Result: the qualification and scoring model. | Workshop over wanneer een lead gekwalificeerd is: criteria, leadscoring en de overdracht aan sales. Resultaat: het kwalificatie- en scoringsmodel. |
| Lead Scoring & Campaign Flow Workshop | Follow-up workshop to finalise the lead scoring model and connect it to the campaign flow. | Vervolgworkshop om het leadscoringmodel af te ronden en te koppelen aan de campagneflow. |
| Technical Setup & Asset Training I `?` | Session on the technical setup (tracking, domains, compliance, integrations) and the first training in creating marketing assets. | Sessie over de technische inrichting (tracking, domeinen, compliance, integraties) en de eerste training in het maken van marketingassets. |
| Technical Setup & Asset Training II `?` | Follow-up session on the technical setup and training in creating marketing assets such as landing pages, forms and emails. | Vervolgsessie over de technische inrichting en training in het maken van marketingassets zoals landingspagina's, formulieren en e-mails. |
| Permissions, Dashboards & Reporting Workshop | Workshop on who sees and edits what (users, teams, permissions) and on the dashboards and reports marketing needs. Result: the permission structure and report requirements for the build. | Workshop over wie wat ziet en mag aanpassen (gebruikers, teams, rechten) en over de dashboards en rapportages die marketing nodig heeft. Resultaat: de rechtenstructuur en de rapportagebehoeften voor de inrichting. |
| Campaign Validation & Analytics Session | Session in which the first campaign set-up is validated and the analytics are reviewed: what is measured and how results are read. | Sessie waarin de eerste campagne-inrichting wordt gevalideerd en de analytics worden doorgenomen: wat wordt gemeten en hoe resultaten worden gelezen. |
| Overall & Campaign Check-in Session | Final walk-through of the overall set-up and the campaigns before go-live. Open points are resolved before the go-live decision. | Laatste doorloop van de totale inrichting en de campagnes vóór go-live. Open punten worden opgelost vóór het go-live-besluit. |
| Key User Training (prep) `?` | Preparation of the key user training: material and exercises based on the configured environment. | Voorbereiding van de key-usertraining: materiaal en oefeningen op basis van de ingerichte omgeving. |
| Admin User Training (prep) `?` | Preparation of the admin training: material and exercises on users, permissions, workflows and data quality. | Voorbereiding van de admintraining: materiaal en oefeningen over gebruikers, rechten, workflows en datakwaliteit. |
| General Setup | Technical set-up of HubSpot marketing: tracking, domains and subdomains, compliance and plug-and-play integrations. | Technische inrichting van HubSpot marketing: tracking, domeinen en subdomeinen, compliance en plug-and-play integraties. |
| GDPR Setup | Set-up of consent, subscription types, cookie banner, double opt-in and marketing contacts as agreed in the GDPR workshop. | Inrichting van consent, subscription types, cookiebanner, double opt-in en marketingcontacten zoals afgesproken in de GDPR-workshop. |
| Lead Qualification & Scoring | Set-up of the lead qualification and lead scoring as agreed in the workshops. | Inrichting van de leadkwalificatie en leadscoring zoals afgesproken in de workshops. |
| Campaign Assets | Creation of the campaign assets for the first campaign flow: landing pages, forms, emails, ads, social posts and the connected workflows. | Opbouw van de campagne-assets voor de eerste campagneflow: landingspagina's, formulieren, e-mails, advertenties, social posts en de bijbehorende workflows. |
| Dashboards & reports | Build of the dashboards and reports agreed in the workshops. | Opbouw van de dashboards en rapporten die in de workshops zijn afgesproken. |
| Users, Teams & Permission sets | Set-up of users, teams and permission sets as agreed in the permissions workshop. | Inrichting van gebruikers, teams en rechtensets zoals afgesproken in de rechtenworkshop. |
| Go-Live Deploy & Hypercare | Go-live of the configuration, followed by hypercare: solving start-up issues, following usage and data quality, small adjustments and handover to the key users. | Go-live van de inrichting, gevolgd door hypercare: aanloopproblemen oplossen, gebruik en datakwaliteit volgen, kleine aanpassingen en overdracht aan de key users. |

`?` Zie de vragen bovenaan (Technical Setup I/II en de twee losse
training-voorbereidingen). Zonder tekst: de acht Preparation-regels van de
kick-off en de zeven workshops.

## 7. CMS Implementation (`cms_implementation`) - alles `?` (alleen op regelnaam gebaseerd)

| Activiteit | English | Nederlands |
|---|---|---|
| CMS Kick-off / Approach | Introduction to the project, the approach and the upcoming sessions, including a walk-through of the current website. Result: a shared view of planning, approach and scope. | Kennismaking met het project, de aanpak en de komende sessies, inclusief een doorloop van de huidige website. Resultaat: een gedeeld beeld van planning, aanpak en scope. |
| Setup & future Branding | Session on the brand guidelines and the desired look and feel of the website. The input is used to set up the theme and branding in HubSpot. | Sessie over de huisstijl en de gewenste look and feel van de website. De input wordt gebruikt om het thema en de branding in HubSpot in te richten. |
| Page Template Review | Session to review the page templates with the client. Feedback is used to finalise templates and modules. | Sessie om de paginatemplates samen met de klant door te nemen. De feedback wordt gebruikt om templates en modules af te ronden. |
| CMS Training I | First training for the people who maintain the website: creating and editing pages, using templates and modules. | Eerste training voor de mensen die de website beheren: pagina's maken en aanpassen, templates en modules gebruiken. |
| CMS Training II | Follow-up training on the more advanced use of the CMS and the agreed way of working. | Vervolgtraining over het geavanceerdere gebruik van het CMS en de afgesproken werkwijze. |
| Migration Session I | First session on migrating the existing website content: what moves, what is rewritten and what is dropped. | Eerste sessie over de migratie van de bestaande websitecontent: wat gaat mee, wat wordt herschreven en wat vervalt. |
| Migration Session II | Follow-up session on the migration: review of migrated pages and agreements on the remaining content. | Vervolgsessie over de migratie: de gemigreerde pagina's doornemen en afspraken maken over de resterende content. |
| Setup Checkin & Fine Tuning Alignment I | Check-in on the configured website with the client. Feedback is collected and agreed for fine-tuning. | Check-in over de ingerichte website met de klant. Feedback wordt opgehaald en afgestemd voor de fine-tuning. |
| Setup Checkin & Fine Tuning Alignment II | Second check-in on the website after the first round of fine-tuning. Remaining points are agreed before go-live. | Tweede check-in over de website na de eerste ronde fine-tuning. Resterende punten worden afgesproken vóór go-live. |
| Setup & Branding | Set-up of the theme and branding in HubSpot CMS according to the brand guidelines: colors, fonts, logo and global elements. | Inrichting van het thema en de branding in HubSpot CMS volgens de huisstijl: kleuren, lettertypen, logo en globale elementen. |
| Page Templates & Modules | Build of the page templates and reusable modules agreed with the client. | Opbouw van de paginatemplates en herbruikbare modules die met de klant zijn afgesproken. |
| Fine Tuning after Feedback | Processing of the feedback from the check-ins: adjustments to templates, modules and pages. | Verwerking van de feedback uit de check-ins: aanpassingen aan templates, modules en pagina's. |
| Redirect Setup | Set-up of the redirects from the old to the new URLs so that no traffic or search ranking is lost. | Inrichting van de redirects van oude naar nieuwe URL's, zodat verkeer en vindbaarheid niet verloren gaan. |
| Migration Support | Support in migrating the existing website content into the new templates. | Ondersteuning bij het migreren van de bestaande websitecontent naar de nieuwe templates. |
| Users, Teams & Permission sets | Set-up of users, teams and permission sets for the CMS. | Inrichting van gebruikers, teams en rechtensets voor het CMS. |

## 8. DealHub Implementation (`dealhub_implementation`) - alles `?` (alleen op regelnaam gebaseerd)

De sessies zijn de afstemming met de klant; de Setup-regels met dezelfde naam
zijn het bouwwerk zelf (niet gekoppeld, zoals in het rulebook staat).

| Activiteit | English | Nederlands |
|---|---|---|
| CPQ Kick-off / Approach | Introduction to the project, the approach and the upcoming sessions, including a walk-through of the current quoting process. Result: a shared view of planning, approach and scope. | Kennismaking met het project, de aanpak en de komende sessies, inclusief een doorloop van het huidige offerteproces. Resultaat: een gedeeld beeld van planning, aanpak en scope. |
| Setup Analysis, Reverse Demo | Session in which the client shows how quotes and approvals work today (reverse demo). The input is used for the CPQ set-up. | Sessie waarin de klant laat zien hoe offertes en goedkeuringen nu verlopen (reverse demo). De input wordt gebruikt voor de inrichting van de CPQ. |
| Playbook Setup | Session on the quoting playbook: steps, questions and approvals for the sales team. Result: the agreed playbook design. | Sessie over de offerte-playbook: stappen, vragen en goedkeuringen voor het salesteam. Resultaat: het afgestemde playbookontwerp. |
| Product Setup | Session on the product catalog: products, bundles and attributes. Result: the agreed product structure. | Sessie over de productcatalogus: producten, bundels en attributen. Resultaat: de afgestemde productstructuur. |
| Pricing & Discount Setup | Session on prices, price lists and discount policy. Result: the agreed pricing and discount structure. | Sessie over prijzen, prijslijsten en kortingsbeleid. Resultaat: de afgestemde prijs- en kortingsstructuur. |
| Pricing & Discount Rule Setup | Session on the rules for pricing, discounts and approvals. Result: the agreed rules per scenario. | Sessie over de regels voor prijzen, kortingen en goedkeuringen. Resultaat: de afgestemde regels per scenario. |
| Data Migration Alignment | Session on which product, price and quote data moves to DealHub, from which sources and in which format. | Sessie over welke product-, prijs- en offertedata naar DealHub gaat, uit welke bronnen en in welk formaat. |
| DealRoom Setup | Session on the DealRoom: layout, content and how it is shared with customers. | Sessie over de DealRoom: opzet, inhoud en hoe deze met klanten wordt gedeeld. |
| Setup Checkin Session I | Check-in on the configured DealHub set-up with the client. Feedback is collected and agreed for rework. | Check-in over de ingerichte DealHub-omgeving met de klant. Feedback wordt opgehaald en afgestemd voor de aanpassingen. |
| Setup Checkin Session II | Second check-in after the first round of rework. Remaining points are agreed. | Tweede check-in na de eerste ronde aanpassingen. Resterende punten worden afgesproken. |
| Final wrap-up (before training) | Final walk-through of the DealHub set-up before the training. Open points are resolved. | Laatste doorloop van de DealHub-inrichting vóór de training. Open punten worden opgelost. |
| Playbook Setup (build) | Build of the quoting playbook in DealHub as agreed in the session. | Opbouw van de offerte-playbook in DealHub zoals afgesproken in de sessie. |
| Product Setup (build) | Build of the product catalog in DealHub: products, bundles and attributes. | Opbouw van de productcatalogus in DealHub: producten, bundels en attributen. |
| Pricing & Discount Setup (build) | Build of the prices, price lists and discount structure in DealHub. | Opbouw van de prijzen, prijslijsten en kortingsstructuur in DealHub. |
| Pricing & Discount Rule Setup (build) | Build of the pricing, discount and approval rules in DealHub. | Opbouw van de prijs-, korting- en goedkeuringsregels in DealHub. |
| Data Migration Alignment (build) | Preparing and loading the agreed product, price and quote data into DealHub. | Voorbereiden en laden van de afgesproken product-, prijs- en offertedata in DealHub. |
| DealRoom (build) | Build of the DealRoom as agreed in the session. | Opbouw van de DealRoom zoals afgesproken in de sessie. |
| Fine Tuning, Rework | Processing of the feedback from the check-ins: adjustments to the DealHub set-up. | Verwerking van de feedback uit de check-ins: aanpassingen aan de DealHub-inrichting. |

---

## Wat er technisch gebeurt na akkoord

- Teksten worden `comment` (EN + NL) op de regels in `src/lib/templates.ts`.
- De bestaande teksten worden toegevoegd aan `src/lib/templateComments.ts`, zodat
  opgeslagen estimations de nieuwe tekst krijgen zolang de regel nog de oude
  template-tekst heeft; zelf aangepaste teksten blijven staan.
- Gekoppelde regels zonder tekst: de oude V3-tekst wordt daar verwijderd. Let op:
  `refreshTemplateComments` slaat een regel nu over zodra de nieuwe tekst leeg is
  (`!current`). Voor opgeslagen estimations moet dat een kleine aanpassing krijgen,
  anders houden die de oude "Prep Miro & Deck" onder hun sessie. Nieuwe
  estimations krijgen het sowieso goed.
- Dit document wordt omgezet in een korte sectie in
  `docs/estimation-rulebook.md` (de schrijfregels bovenaan), en dit bestand
  verdwijnt.
