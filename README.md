# Voortgangsbalk

Een mod voor Claude Code die boven het invoerveld een voortgangsbalk toont zolang Claude aan een taak werkt.

- De mod vraagt Claude om bij elke taak eerst een stappenplan te maken. Daarmee vult de balk zich met het aantal afgeronde stappen (bijv. `60% · 3 klaar, 2 te gaan · 1m12s`) en staat eronder waar Claude nu mee bezig is.
- Zolang er nog geen stappenplan is (bijv. bij een korte vraag), schuift er een blokje heen en weer, met het aantal acties en de verstreken tijd.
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
