/**
 * Migration : la moyenne de 12/20 de la première édition (`edition-2026`)
 * n'est plus une condition bloquante.
 *
 * La moyenne reste demandée et affichée dans le dossier — c'est une donnée
 * utile au staff — mais elle ne compte plus comme critère d'éligibilité et
 * ne doit plus apparaître comme condition dans les annonces publiques (page
 * d'accueil, fiche d'édition, page de pré-inscription, règlement).
 *
 * `checkEligibility` (packages/shared/src/rules.js) ne lève le signalement
 * `grade_below_threshold` que si `gradeThreshold` est strictement positif —
 * passer `0` l'éteint sans toucher au reste des contrôles (âge, catégorie,
 * place restante, doublon). Les écrans publics masquent déjà le fait
 * « seuil » dès que `rules.gradeThreshold` est à `0` (valeur fausse en JS).
 *
 *   node apps/api/src/migrations/2026-11-seuil-moyenne-informatif.js          (aperçu)
 *   node apps/api/src/migrations/2026-11-seuil-moyenne-informatif.js --write  (applique)
 */
import mongoose from 'mongoose'
import config from '../core/config.js'

const WRITE = process.argv.includes('--write')
const SLUG = 'edition-2026'

async function main() {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 })
  const db = mongoose.connection.db
  console.log(`base : ${db.databaseName}${WRITE ? '' : '  (aperçu, aucune écriture)'}\n`)

  const editions = db.collection('editions')
  const edition = await editions.findOne({ slug: SLUG }, { projection: { slug: 1, rules: 1 } })

  if (!edition) {
    console.log(`aucune édition avec le slug « ${SLUG} » : rien à faire.`)
    await mongoose.disconnect()
    return
  }

  console.log(`édition trouvée : ${edition.slug} — seuil actuel : ${edition.rules?.gradeThreshold ?? '(aucun)'}`)

  if (!edition.rules?.gradeThreshold) {
    console.log('déjà sans seuil bloquant : rien à faire.')
    await mongoose.disconnect()
    return
  }

  if (WRITE) {
    const result = await editions.updateOne({ slug: SLUG }, { $set: { 'rules.gradeThreshold': 0 } })
    console.log(`  → seuil ramené à 0 (informatif, non bloquant) : ${result.modifiedCount} édition modifiée`)
  } else {
    console.log('  → le seuil serait ramené à 0 (informatif, non bloquant)')
  }

  console.log(WRITE ? '\nmigration appliquée.' : '\naperçu terminé — relancez avec --write pour appliquer.')
  await mongoose.disconnect()
}

main().catch((error) => {
  console.error('échec de la migration :', error.message)
  process.exit(1)
})
