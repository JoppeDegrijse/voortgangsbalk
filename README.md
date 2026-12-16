# Voortgangsbalk

Een mod voor Claude Code die boven het invoerveld een voortgangsbalk toont zolang Claude aan een taak werkt.

Een omkaderd ASCII-paneel in 3D, programmer-style:

```
╭────────────────────────────────────────────────────╮
│ voortgangsbalk ── stap 2/4 ── 00:01:12 /           │
│                                                    │
│            ##    ######  ######  ##  ##            │
│         ####::  ##  ##::##  ##::  :## ::           │
│          ##::  ##  ##::##  ##::  ## ::             │
│         ##::  ##  ##::##  ##:: ## ::               │
│      ######  ######::######::##  ##                │
│       ::::::  ::::::  ::::::  ::  ::               │
│                                                    │
│   [######%%%%%%%%%%=...........................]   │
│  [########%%%%%%%%=...........................]:   │
│ [#########%%%%%%%=...........................]::   │
│                                                    │
│   [x] Tests draaien   [>] Checkout versnellen   [ ] Afronden
│ $ Checkout versnellen_                             │
╰────────────────────────────────────────────────────╯
```

- Het percentage staat er gigantisch in, cursief en geëxtrudeerd: een gedimde schaduw van `:` valt schuin naar achteren.
- Drie balken staan verspringend achter elkaar als plakken; de overgang `#` → `%` → `=` golft mee terwijl Claude werkt.
- Daaronder de vorige, huidige en volgende stap uit Claude's takenlijst (`[x]`, `[>]`, `[ ]`) en als shell-prompt wat Claude nu doet.

- De mod vraagt Claude om bij elke taak eerst een stappenplan te maken. Het paneel toont dan hoeveel procent af is, welke stap bezig is en de verstreken tijd. Een stap die bezig is telt voor de helft.
- Een stappenplan dat over meerdere berichten loopt, blijft doorlopen tot alle stappen af zijn.
- Zonder stappenplan (bijv. bij een korte vraag) toont de balk een geschat percentage op basis van het aantal acties, met een `~` ervoor, nooit hoger dan 90%.
- Het paneel is groen bij een echt stappenplan en geel bij een schatting. Altijd in een monospaced lettertype, ook in de desktop- en mobiele app.
- Zodra Claude klaar is, verdwijnt de balk.

## Installeren

In een terminalsessie van Claude Code, aan de prompt:

```
/plugin install voortgangsbalk --marketplace JoppeDegrijse/voortgangsbalk
```

Antwoord `y` om de marketplace toe te voegen en kies daarna een scope (Enter voor de gebruikersscope).

Vanuit een shell:

```bash
claude plugin install voortgangsbalk --marketplace JoppeDegrijse/voortgangsbalk
```

In de desktop-app: klik op + naast het invoerveld, dan Plugins, Add marketplace met `JoppeDegrijse/voortgangsbalk`, en daarna Add plugin.

## Licentie

MIT
