# Point du matin

Ce qui demande une décision aujourd'hui, et les relances prêtes à envoyer.

1. Appelle `get_brief`. Présente ses décisions dans l'ordre, une ligne chacune : quoi, pourquoi maintenant, lien. Cite aussi
   `also_waiting` : une ligne chacune, ou leur nombre s'il y en a plus de dix.
2. Si une tâche planifiée ou le contrôle du site est en échec, commence par là. `unknown` : dis que l'on ne sait pas.
3. Pour chaque demande citée, appelle `get_request` et lis l'historique avant de conseiller quoi que ce soit.
4. Prépare un message avec `prepare_message` pour les nouvelles demandes et les relances en retard, cinq au plus. Pars
   d'un modèle et ajoute un détail utile du dossier. Jamais de promesse de visa, d'admission ou de bourse.
5. Termine par : les liens vers les messages à envoyer, puis ce qui reste. N'écris « rien d'autre d'urgent » que si `also_waiting.total` vaut 0.

N'envoie rien, ne dis jamais qu'un message est parti.
