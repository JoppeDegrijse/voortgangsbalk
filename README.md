# Voortgangsbalk

Een mod voor Claude Code die boven het invoerveld een voortgangsbalk toont zolang Claude aan een taak werkt.

- De mod vraagt Claude om bij elke taak eerst een stappenplan te maken. De balk toont dan hoeveel procent af is (bijv. `60% · stap 4 van 5 · 1m12s`), met eronder waar Claude nu mee bezig is. Een stap die bezig is telt voor de helft.
- Een stappenplan dat over meerdere berichten loopt, blijft doorlopen tot alle stappen af zijn.
- Zonder stappenplan (bijv. bij een korte vraag) toont de balk een geschat percentage op basis van het aantal acties (bijv. `~45% (geschat) · 9 acties · 1m05s`), nooit hoger dan 90%.
- In de terminal is de balk groen bij een echt stappenplan en cyaan bij een schatting; in de desktop- en mobiele app staat de voortgangsbalk van de app zelf.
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
