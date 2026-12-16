# Voortgangsbalk

Een mod voor Claude Code die boven het invoerveld een voortgangsbalk toont zolang Claude aan een taak werkt.

Old-school ASCII in 3D, programmer-style:

```
   ________________________________
  /▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒/           /│ stap 3/4 · 00:01:12  /
 /▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒/___________/ │
│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓██│           │  │  _  _
│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓█│           │ /  |_  _|O/
│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│___________│/   |_| _|/O
$ Teststap 3 uitvoeren_
```

Een lichtstreep (`█`) schuift over het gevulde deel, het percentage staat er groot naast in zevensegmentcijfers, en achter de tijd draait een spinner.

- De mod vraagt Claude om bij elke taak eerst een stappenplan te maken. De balk toont dan hoeveel procent af is, welke stap bezig is en de verstreken tijd; eronder staat als shell-prompt waar Claude nu mee bezig is. Een stap die bezig is telt voor de helft.
- Een stappenplan dat over meerdere berichten loopt, blijft doorlopen tot alle stappen af zijn.
- Zonder stappenplan (bijv. bij een korte vraag) toont de balk een geschat percentage op basis van het aantal acties, met een `~` ervoor (bijv. `~53%  9 ops`), nooit hoger dan 90%.
- Het blok is groen bij een echt stappenplan en geel bij een schatting. Altijd in een monospaced lettertype, ook in de desktop- en mobiele app.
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
