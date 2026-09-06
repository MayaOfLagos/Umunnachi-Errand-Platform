# Log — append only

One line per entry, newest at the bottom. Never open this file in an editor; append from the shell:

    echo "[$(date +%H:%M)] [Okoro] @Obi requesting admin_orders view (contract updated)" >> "C:/Users/DELL/errand_app/docs/agents/05-LOG.md"

Prefixes: `@main` supervisor · `@Obi` `@Amara` … a named agent · `@all` broadcast. Read the tail (`tail -40`) before every work session.

---
