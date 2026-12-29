# Incident

Comprendre une panne, protéger les étudiants, corriger une seule fois.

1. `get_platform_health` : tâches, contrôle du site, sauvegarde, version en ligne. Note l'heure et ce qui est `unknown`.
2. Le formulaire du site marche-t-il ? C'est le plus urgent : une demande perdue est un étudiant perdu.
3. La panne suit-elle une mise en ligne ? Conseille de republier la dernière bonne version dans Netlify
   (`documentation/operations.md`). C'est une personne qui le fait.
4. Cherche une issue ouverte sur la même erreur et complète-la. Sinon ouvre-en une seule, étiquetée `bug`, **sans aucune donnée personnelle** :
   symptôme, heure, étapes, cause probable, test qui prouvera la correction.
5. Corrige dans une branche avec un test qui échoue avant et passe après, puis ouvre une pull request étiquetée
   `agent`. Jamais plus de deux ouvertes en même temps, et aucun secret de production dans la séance.
6. Argent, droits, données personnelles ou migration : demande une seconde relecture.
