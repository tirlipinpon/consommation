# L’essai entre dans la Sync comme les autres fiches coach

Avec un **Compte**, la fiche **Essai** s’aligne comme les autres collections coach (LWW sur `updatedAt`, deletes en file, flush au `fullSync`). Les **Essais** partent avant les **Retours d’essai** et les **Rappels fin d’essai**. Le lien `essaiId` (plus les copies jour / substance / proposition déjà sur le retour local) voyage aussi ; les retours cloud déjà syncés sans lien restent orphelins — on ne reconstitue pas. Pas de cascade : effacer un essai n’efface pas un retour déjà déposé.

## Considered Options

- Reconstituer un essai depuis envie + action sur les anciens retours — rejeté : ambigu dès qu’il y a deux essais.
- Sync « spéciale » des essais hors LWW — rejeté : même sensation hors ligne / conflit partout.
- Cascade delete retour quand l’essai disparaît — rejeté : un verdict déjà donné ne doit pas s’effacer avec la fiche.
