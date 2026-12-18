# Pulmonologic Master

An interactive course in pulmonology: lung function testing, blood gases, asthma, COPD, acute respiratory care and the conditions that mimic them. Eighteen topics, 65 interactive tools, 180 questions, 36 branching cases and 248 flashcards. Every threshold, dose and formula links to the guideline, standard, trial or FDA label it comes from (checked December 2026).

## What is inside

- **Lung function and gas exchange:** GLI Global spirometry calculator (official LMS tables), ERS/ATS 2022 interpreter, lung volumes, DLCO with Hb adjustment, flow-volume loop generator and upper-airway lab, ABG interpreter, A-a gradient, oxygen dissociation curve, hypoxemia simulator, oxygen devices.
- **Asthma:** GINA 2026 diagnosis walker, PEF variability, FeNO, control and the two treatment tracks, ICS dose bands, inhaler technique, action plan, severe asthma and biologic picker, attack severity, PRAM, ED pathway and doses.
- **COPD:** GOLD grade, CAT, mMRC, ABE groups, initial and follow-up treatment, eosinophils and ICS, long-term oxygen, BODE, smoking cessation, vaccines, lung volume reduction, exacerbation severity and NIV.
- **Acute care and ventilation:** ventilator waveforms, peak and plateau, auto-PEEP, PBW tidal volume, bronchiolitis, croup score, asthma predictive index.
- **Differential:** asthma-COPD overlap, dyspnea engine, bronchiectasis severity index, inducible laryngeal obstruction, restriction walker, neuromuscular monitoring, obesity and lung function.

Progress is stored in the browser only. The app works offline after the first visit.

## Develop

```bash
npm ci
npm run dev        # local server
npm run check      # content integrity (sources, tools, questions)
npm run build      # type-check and production build
```

Content lives in `src/content/domains/*.ts`; calculators and simulators in `src/lib/clinical/*.ts`; interactive tools in `src/components/tools/*.tsx`. The Sources page lists every reference and flags those read only as an abstract or secondary summary.
