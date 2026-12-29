# Relances

Traiter les demandes en retard sans en oublier ni insister.

1. `list_requests` avec `view: overdue`, puis `view: waiting`.
2. `get_request` pour chacune (dix au plus par séance). Regarde combien de relances sont restées sans réponse.
3. Moins de trois relances : `prepare_message`, différent du précédent.
4. Trois relances sans réponse ou plus : `propose_close` avec `lost_no_response` et le motif `no_response`.
5. En attente de paiement : rappelle le montant convenu et les instructions (`payment_instructions`), sans pression.
6. Résume : messages prêts, clôtures proposées, cas à traiter par téléphone.
