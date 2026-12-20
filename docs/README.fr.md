# JSON Atlas

[English](../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md)

**Ouvrez uniquement les branches JSON que vous voulez lire.**

JSON Atlas est un lecteur et éditeur libre et gratuit pour les fichiers locaux JSON, JSONL et NDJSON. Développez les données imbriquées, recherchez des champs par clé ou par valeur et modifiez le texte source dans la vue IDE. L’application analyse, indexe et recherche le contenu localement ; rien n’est envoyé.

[![Release](https://img.shields.io/github/v/release/The-cute-cat/json-atlas?label=release)](https://github.com/The-cute-cat/json-atlas/releases)
[![CI](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/The-cute-cat/json-atlas/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](../LICENSE)

[Site du projet](https://the-cute-cat.github.io/json-atlas/) · [Essayer dans le navigateur](https://the-cute-cat.github.io/json-atlas/app.html) · [Télécharger l’application de bureau](https://github.com/The-cute-cat/json-atlas/releases) · [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) · [Signaler un problème](https://github.com/The-cute-cat/json-atlas/issues/new/choose)

![Exemple de réponse d’API affichée dans l’arborescence de JSON Atlas](../assets/screenshots/hero.png)

**Un million d’enregistrements dans un fichier JSONL de 10 Go.** Lors d’un test de la version de bureau pour Windows, JSON Atlas a affiché la racine en **5,36 s** au premier lancement et en **0,92–1,09 s** lors de deux réouvertures avec un index enregistré. Vous pouvez naviguer pendant la vérification. [Consulter les mesures de 1, 5 et 10 Go](performance.md).

### Pourquoi l’avoir créé

J’ouvrais souvent un fichier JSON pour chercher un seul champ et je trouvais des branches inutiles qui occupaient presque tout l’écran. Plus l’imbrication était profonde, plus il était difficile de suivre la branche qui m’intéressait. J’ai créé JSON Atlas pour pouvoir ouvrir cette branche un niveau à la fois et laisser le reste replié.

## Fonctionnalités

- **Lecture :** développement façon carte mentale, déplacement et zoom, aperçu des champs longs avec texte intégral à la demande, et JSON intégré dans des chaînes ouvert comme sous-arborescence virtuelle.
- **Recherche :** respect de la casse, mots entiers Unicode et expressions régulières courantes, avec portée facultative limitée au nœud sélectionné et navigation bidirectionnelle dans les résultats.
- **Fichiers volumineux :** les branches s’ouvrent par lots avec lectures paginées ; au-delà du seuil, un index sur disque en arrière-plan fournit les pages à la demande, et les analyses et recherches peuvent être annulées.
- **JSONL :** ouvre directement les enregistrements ligne par ligne sans les convertir d’abord en tableau JSON.
- **Modification :** édition des nœuds de l’arborescence et vue texte IDE partageant le même contenu et le même historique d’annulation, avec mise en forme, enregistrement et Enregistrer sous pour les petits fichiers ; les fichiers volumineux indexés restent en lecture seule.
- **Export de modèles :** prévisualisez, copiez ou enregistrez des modèles déduits de fichiers JSON éligibles pour Java, Kotlin, TypeScript, C#, Python, Go et Rust.
- **Organisation :** masquez des champs, réutilisez des modèles de développement et conservez les éléments de tableau développés lors d’un changement de fichier ou d’une restauration de session.
- **Confidentialité :** le contenu des fichiers n’est jamais envoyé ; analyse, indexation et recherche s’exécutent localement.

### Choisir une édition

| | Bureau Windows | Navigateur |
| --- | --- | --- |
| Usage | Lecture et édition locales au quotidien | Essai sans installation ; commencez par de petits fichiers |
| Gestion des fichiers | Construit un index sur disque au-delà du seuil et lit par pages | Analyse en mémoire sous le seuil et refuse les fichiers plus grands |
| Enregistrement | Écrit dans le fichier d’origine ou enregistre une copie | Télécharge une copie modifiée |
| Édition de gros fichiers | Le mode indexé est en lecture seule | L’IDE limite la structure et la taille du texte |

L’édition navigateur charge les ressources du site à la première visite mais traite le contenu du fichier dans votre navigateur. La version HTML autonome peut être enregistrée et exécutée hors ligne ; les limites du navigateur peuvent affecter les tâches en arrière-plan. Utilisez l’application de bureau pour les fichiers volumineux — le temps d’indexation initial dépend des données et de l’appareil.

## Installation

[Releases](https://github.com/The-cute-cat/json-atlas/releases) propose les versions stables et préliminaires : un programme d’installation EXE bilingue Windows et un ZIP portable, ainsi que des programmes MSI séparés en anglais (`en-US`) et en chinois simplifié (`zh-CN`) pour les versions stables. Les versions stables Windows sont aussi publiées sur le [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) au format MSIX ; l’édition du Store se met à jour via Microsoft Store et affiche la version du paquet (par exemple `1.5.0.0`) plutôt que la version de l’application (`0.5.0`).

L’interface utilise la première langue prise en charge dans votre liste de préférences (anglais et chinois simplifié ; anglais par défaut). Changez-la dans **Settings → Appearance and view → Interface language**, puis redémarrez l’application de bureau ou actualisez la version web pour l’appliquer.

| Édition | Prérequis et installation |
| --- | --- |
| Bureau Windows | Windows 10/11 (64 bits) et Microsoft Edge WebView2. Utilisez le programme EXE/MSI ou le paquet portable de [Releases](https://github.com/The-cute-cat/json-atlas/releases). |
| Microsoft Store | Windows 10/11 (64 bits). Version stable depuis le [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) ; les mises à jour viennent du Store, la vérification intégrée ne cible donc que GitHub Releases. |
| Navigateur | Ouvrez l’[application web](https://the-cute-cat.github.io/json-atlas/app.html). La version HTML autonome fonctionne hors ligne ; l’enregistrement télécharge une copie modifiée. |
| Aperçu macOS | Apple silicon et macOS 15 ou ultérieur. Téléchargez l’artefact depuis une [exécution réussie du workflow d’aperçu](https://github.com/The-cute-cat/json-atlas/actions/workflows/macos-preview.yml). Non notariée ; Gatekeeper peut la bloquer. |
| Bureau Linux | Prise en charge officielle x86_64 à partir de la version stable 0.6.0 : `.deb` pour Ubuntu 24.04 / 26.04 LTS, Debian 12 / 13 ou Linux Mint 22.x ; `.rpm` pour Fedora Workstation 44 / 45. Arch Linux et openSUSE Tumbleweed peuvent essayer l’AppImage. |

L’application de bureau vérifie chaque jour les versions stables sur GitHub Releases ; **Check for updates** ouvre une boîte de dialogue indiquant le résultat et permettant de désactiver les vérifications automatiques. Lorsqu’une mise à jour stable inclut un paquet Linux correspondant, **Download update** ouvre le téléchargement de l’installateur dans votre navigateur ; installez-le par-dessus la version actuelle ou remplacez l’AppImage. Si l’application signale une absence de runtime WebView2, installez Evergreen Runtime depuis [Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download).

Les programmes d’installation Windows peuvent associer `.json`, `.jsonl`, `.ndjson` et `.jsonlines`. Le programme EXE propose ce choix tandis que le MSI enregistre ces types ; désinstallez le EXE avant de passer au MSI. Si une autre application est définie par défaut, choisissez JSON Atlas dans *Paramètres → Applications → Applications par défaut* de Windows. La désinstallation du MSI efface sans confirmation les paramètres locaux, l’historique de lecture et le cache de l’utilisateur actuel ; les mises à niveau les conservent. Seuls les répertoires propres à l’application sont nettoyés et les données des autres utilisateurs Windows ne sont pas touchées. Sous macOS, désinstallez en plaçant l’application dans la corbeille ; des données peuvent subsister dans `~/Library/Application Support/io.hopecat.jsonatlas` et `~/Library/Caches/io.hopecat.jsonatlas`.

Sous Linux, installez le DEB avec `sudo apt install ./package.deb` ou le RPM avec `sudo dnf install ./package.rpm`. Les versions avec balises préliminaires sont des aperçus. Pour supprimer les caches d’index avant de désinstaller, fermez JSON Atlas et exécutez `json-atlas --clean-index-cache` (ou `./YourFile.AppImage --clean-index-cache`) en tant qu’utilisateur de bureau sans sudo ; cela conserve les documents et les paramètres. Retirez ensuite le paquet avec `apt remove` ou `dnf remove`. Voir les [instructions de compilation et de test pour Linux](../CONTRIBUTING.md#linux-x86_64-构建与验收).

La prise en charge officielle des IDE commence avec la version stable **0.6.0** via les extensions **JSON Atlas Local**, qui offrent un aperçu en arborescence en lecture seule des fichiers locaux JSON et JSON Lines enregistrés jusqu’à 32 Mio.

| Extension | Prérequis | Installation |
| --- | --- | --- |
| VS Code | VS Code de bureau 1.90 ou ultérieur | [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=The-cute-cat.json-atlas-local) · [Guide VS Code](../extensions/vscode/README.md) |
| IntelliJ Platform | L’extension 0.1.8 nécessite 2026.2 (build `262`) ou ultérieur avec JCEF | [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37319-json-atlas-local) · [Guide IntelliJ Platform](../extensions/intellij/README.md) |

### Vérifier les téléchargements des versions

Les programmes d’installation Windows et l’exécutable portable distribués via GitHub Releases ne portent pas de signature de code Windows ; Windows peut donc afficher un avertissement SmartScreen ou un éditeur inconnu. Pour les versions qui incluent des attestations de build GitHub Actions, vérifiez avec [GitHub CLI](https://cli.github.com/), en remplaçant `downloaded-file` par le chemin de la pièce jointe d’origine (vérifiez les ZIP avant de les extraire) :

```sh
gh attestation verify "downloaded-file" --repo The-cute-cat/json-atlas
```

Les attestations vérifient la provenance du build et l’intégrité du fichier ; Windows applique ses propres contrôles de signature et peut afficher un avertissement même après une vérification réussie. [Guide GitHub sur les attestations de build](https://docs.github.com/en/actions/concepts/security/artifact-attestations)

## Prise en main

1. Déposez un fichier dans l’application, ouvrez-le avec Ctrl/⌘+O ou double-cliquez sur un fichier JSON / JSONL associé. JSONL s’ouvre directement avec un enregistrement par ligne.
2. Cliquez sur la flèche d’un nœud pour le développer. Faites glisser le fond ou faites défiler pour vous déplacer ; maintenez Ctrl/⌘ en faisant défiler pour zoomer. Les petits fichiers sont analysés en mémoire ; les grands sont chargés par pages.
3. Appuyez sur Ctrl/⌘+F pour la recherche avancée. Changez de fichier ouvert dans la barre latérale ; la version de bureau distingue les fichiers de même nom par leur chemin local complet.
4. Appuyez sur Ctrl/⌘+N pour créer un document JSON vide. Sélectionnez un objet ou un tableau et cliquez sur **+** pour ajouter un enfant ou un élément de tableau. Les modifications appliquées aux nouveaux documents sont enregistrées comme brouillons et restaurées après redémarrage ; enregistrer ou abandonner explicitement un brouillon l’efface.

Collez du JSON ou du JSONL sur le canevas avec Ctrl/⌘+V pour ouvrir un document temporaire ; l’application utilise directement le texte de cet événement de collage. Un document collé démarre non enregistré, est exclu de la restauration au redémarrage de la version de bureau et demande un emplacement lors du premier enregistrement réussi ; une annulation ou un échec laisse le document temporaire. L’édition navigateur ne télécharge qu’une copie. La version de bureau n’accepte que les chemins locaux — copiez les fichiers des partages UNC ou des lecteurs réseau mappés sur un stockage local avant de les ouvrir.

## Vue IDE

Dans **Settings → Appearance and view → File view mode**, choisissez *les structures simples utilisent automatiquement l’IDE* ou *préférer l’IDE* ; l’arborescence par défaut. Utilisez **View → IDE view** pour basculer le fichier courant sur le bureau ou dans le navigateur. Les deux vues partagent le contenu, les modifications et les résultats de recherche, et la recherche dans l’IDE saute à la ligne correspondante.

Le mode automatique s’applique aux structures jusqu’à 2 000 valeurs et 12 niveaux ; préférer l’IDE porte cette limite à 10 000 valeurs et 64 niveaux. Les deux plafonnent à environ 2 millions de caractères et 20 000 lignes, avec retour à l’arborescence au-delà. Les fichiers dépassant le seuil de mémoire ou déjà indexés sur disque utilisent toujours l’arborescence ; désactiver **Limit IDE for complex files** permet d’utiliser l’IDE manuellement pour les fichiers complexes sous le seuil.

L’IDE modifie directement le texte source, y compris renommer des clés et ajouter ou supprimer des champs. Les modifications restent dans une copie de travail jusqu’à ce que **File → Save** (Ctrl/⌘+S) les réécrive ou que **File → Save As** (Ctrl/⌘+Shift+S) exporte une copie. Des erreurs de syntaxe peuvent exister temporairement dans le brouillon et survivre au changement de fichier ; corrigez-les avant de passer à l’arborescence ou d’enregistrer. Les deux vues partagent l’historique d’annulation et de rétablissement sans limite d’étapes pour les fichiers ordinaires ; au-delà du seuil de fichiers volumineux, l’historique est limité à 50 étapes et peut descendre à 10 selon la taille de l’instantané.

Choisissez **Edit → Format document** ou appuyez sur Ctrl+Alt+L / ⌘+⌥+L pour mettre en forme avec une indentation de deux espaces ; JSONL devient un enregistrement par ligne quel que soit l’option premier enregistrement de l’arborescence. La mise en forme valide tout le document, signale les erreurs ou lignes de commentaire et peut être annulée. Le repli, la colorisation des crochets par niveau d’imbrication et les guides de structure facilitent la lecture ; le repli n’affecte que l’affichage, et **Settings → Appearance and view → Keep IDE fold arrows visible** contrôle si les icônes de repli sont toujours affichées. Ctrl/⌘ avec `+` / `-` modifie la taille de police de l’IDE, Ctrl/⌘+0 la réinitialise et Ctrl/⌘+molette zoome aussi. Le zoom n’affecte que l’affichage.

## Raccourcis clavier

Les actions courantes suivent la [carte clavier IDEA pour Windows](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html) et la [carte macOS](https://www.jetbrains.com/help/idea/reference-keymap-mac-default.html) ; d’autres raccourcis et éléments du menu contextuel se personnalisent dans **Settings → Keyboard and menus**. Ctrl ou ⌘ s’affiche selon votre système.

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Ouvrir un fichier / Nouveau document vide | Ctrl+O / Ctrl+N | ⌘+O / ⌘+N |
| Enregistrer / Enregistrer sous | Ctrl+S / Ctrl+Shift+S | ⌘+S / ⌘+Shift+S |
| Annuler / Rétablir | Ctrl+Z / Ctrl+Shift+Z (ou Ctrl+Y) | ⌘+Z / ⌘+Shift+Z |
| Rechercher / Occurrence suivante / précédente | Ctrl+F, F3 / Shift+F3 | ⌘+F, ⌘+G / ⌘+Shift+G |
| Mettre en forme le document IDE | Ctrl+Alt+L | ⌘+⌥+L |
| Basculer arborescence / vue IDE | Ctrl+Alt+V ou Ctrl+Shift+F6 | ⌘+⌥+V |
| Basculer le mode d’édition de l’arborescence | Ctrl+Alt+E ou Ctrl+Shift+E | ⌘+⌥+E |
| Tout développer / Tout replier | Ctrl+Shift+pavé numérique + / − | ⌘+Shift+pavé numérique + / − |
| Paramètres / À propos | Ctrl+Alt+S / F1 | ⌘+, / F1 |
| Fermer le fichier courant | Ctrl+F4 | ⌘+W |

Développer et replier n’agissent que sur l’arborescence et respectent la pagination et les limites de nœuds affichés. Les champs de saisie ordinaires conservent leur propre annulation de texte et le déplacement du curseur ; les raccourcis de document ne s’exécutent pas lorsqu’une boîte de dialogue est ouverte ou qu’une méthode de saisie compose du texte.

## Modification des nœuds

Sélectionnez une carte de nœud et appuyez sur Ctrl/⌘+C pour copier son contenu, comme *Copier le contenu du nœud* dans le menu contextuel : les objets et tableaux deviennent du JSON mis en forme, les chaînes du texte sans guillemets. *Copier le chemin* copie le chemin JSON complet du nœud, par exemple `$.records[0].metadata`. Les champs de saisie, l’IDE et les sélections de texte existantes conservent la copie normale.

Cliquez sur la flèche d’un nœud pour le développer d’un niveau. Double-cliquez sur la ligne verticale d’une branche pour remonter à son parent ; **Settings → Tree reading** permet de modifier cette action ou de la désactiver. Cliquez sur le pourcentage de zoom en bas à droite pour revenir à 100 % autour du centre actuel du canevas.

Avec le clic droit **Masquer temporairement le nœud**, masquez ce nœud et ses descendants dans l’arborescence et la recherche du fichier courant ; maintenez Ctrl en ouvrant le menu contextuel pour ignorer les index de tableau et masquer tous les nœuds correspondants. Restaurez les chemins via **Gérer les règles de masquage** dans le menu contextuel du canevas vide ; les règles temporaires disparaissent à la fermeture du fichier. Dans **More → Éditeur de modèles**, cochez les champs à afficher pour l’ensemble des fichiers et éléments de tableau ; **Appliquer le modèle** enregistre la règle et **Quitter l’éditeur de modèles** abandonne les modifications. Le mode modèle prend en charge la recherche avancée Ctrl/⌘+F, et l’icône en forme d’œil masque ou affiche toutes les correspondances.

Avec le clic droit *Modifier le nœud…*, modifiez chaînes, nombres, booléens, `null`, objets ou tableaux ; les chaînes sont du texte brut tandis que les autres types exigent un JSON valide. Activez **Edit → Edit mode** pour modifier en cliquant sur une carte ; **Edit → Undo changes** utilise l’historique d’annulation partagé. Avec *Vim-style editing shortcuts*, appuyez sur `i` sur le canevas vide pour éditer et sur Échap pour quitter. Les nouveaux documents prennent en charge les modifications structurelles directement sur le canevas ; les fichiers volumineux indexés sur disque et les nœuds JSON virtuels développés depuis des chaînes restent en lecture seule.

Les modifications restent dans une copie de travail. Sur le bureau, Ctrl/⌘+S ou **File → Save** réécrit le fichier d’origine ; s’il a changé sur le disque, l’enregistrement s’arrête et propose de rouvrir ou d’utiliser Enregistrer sous. Vous pouvez encore annuler après l’enregistrement. La fermeture d’un fichier non enregistré ou la sortie demande confirmation ; l’édition navigateur télécharge une copie modifiée. Un JSONL modifié dans l’arborescence n’exporte que les enregistrements valides, en abandonnant commentaires, lignes vides et lignes erronées ignorées ; si des lignes ont été ignorées au chargement, un enregistrement direct invite à utiliser Enregistrer sous. Si un fichier de bureau ouvert est supprimé, la copie en mémoire devient non enregistrée et peut être enregistrée ailleurs ; les fichiers indexés ou déchargés affichent **File missing**.

## Exporter des modèles de données

Ouvrez **More → Export data classes…** avec un fichier JSON respectant la limite de taille du mode conception. Choisissez un langage (POJO, Record ou Lombok pour Java ; types TypeScript ou schémas Zod ; Pydantic ou dataclasses pour Python ; Kotlin, C#, Go, Rust) et le nom du type racine, puis prévisualisez, copiez ou enregistrez le code généré. Les options incluent la détection de candidats enum et dates. L’inférence utilise le document complet ; l’aperçu peut ne montrer que le début des sorties longues, tandis que la copie et l’export utilisent le code complet.

## Recherche

Un champ de recherche rapide se trouve dans la barre d’outils. Appuyez sur Ctrl+F ou choisissez **View → Find…** pour ouvrir la fenêtre volante avancée : faites glisser sa poignée gauche pour la déplacer, cliquez sur l’épingle pour la fixer, et sa position comme son état épinglé sont mémorisés. `Aa` active la casse, `ab` les mots entiers et `.*` les expressions régulières. Entrée / Maj+Entrée, les flèches ou F3 / Shift+F3 parcourent les résultats ; Échap ou × ferme la fenêtre en conservant les résultats. Les expressions régulières prennent en charge groupes, classes de caractères, répétition, ancres et propriétés Unicode ; les lookaround et références arrière ne sont pas pris en charge, et les erreurs s’affichent sous la barre de recherche.

Cliquez d’abord sur un nœud de l’arborescence, puis activez `≡` pour chercher uniquement dans ce nœud et ses descendants ; changer de fichier ou effacer la recherche quitte cette portée. Les champs masqués restent exclus et au plus 1 000 correspondances sont listées.

Rechercher un littéral numérique comme `1e21` correspond aussi aux nombres JSON de même valeur, même si leur écriture diffère ; les expressions régulières et le contenu des chaînes restent comparés au texte.

## Fichiers volumineux et limites connues

Ouvrez **View → Settings… → Performances et mémoire → Seuil des fichiers volumineux** (64 Mo par défaut). La version de bureau indexe sur disque les fichiers plus volumineux et peut réutiliser un index enregistré après redémarrage. Consultez le [guide des fichiers volumineux](guides/large-files.md) (en anglais) pour les options de seuil, la réutilisation des index et les réglages de mémoire.

- **Développement paginé.** Les branches indexées et les branches en mémoire de plus de 3 000 enfants affichent 1 à 1 000 éléments par page (100 par défaut), réglable dans **Performance and memory → Items per page** ; les autres branches en mémoire s’ouvrent en une seule page. Le développement en masse s’interrompt vers 5 000 nœuds affichés ; élaguez les nœuds éloignés ou repliez des branches pour continuer.
- **Chargement paresseux.** Dans **Performance and memory → Large-file reading mode**, choisissez **Lazy loading** pour ouvrir un fichier volumineux avec une seule page et continuer l’analyse au fil des pages. Utilisez **Index navigation** pour suivre la progression, sauter des pages ou créer un index complet. La recherche ne couvre que la page actuelle.
- **Nettoyage de l’index disque.** Dans **Performance and memory**, définissez **Index idle days**, **Index disk budget (MiB)** ou les deux pour supprimer automatiquement les index disque inutilisés (désactivés par défaut) ; les index des fichiers de la barre de fichiers et les index en cours d’utilisation sont conservés.
- **Rendu selon la zone visible :** les grandes arborescences en mémoire diffèrent la mise en page et le dessin des nœuds hors écran ; les arborescences indexées remplacent les feuilles éloignées par des espaces réservés de même taille et les restaurent au retour ou à la sélection d’un résultat de recherche.
- Le cache de pages indexées a un budget fixe et privilégie les pages affichées ; changer la requête ou fermer le document annule la recherche en arrière-plan.
- Les champs longs affichent un aperçu ; une lecture ou copie de texte intégral est limitée à 8 Mio (la recherche n’est pas soumise à cette limite).
- Le mode indexé prend en charge au plus 128 niveaux d’imbrication JSON et des noms de champ jusqu’à 64 Kio.
- L’édition navigateur n’ouvre que les fichiers sous le seuil et charge le fichier entier en mémoire.

Pour les questions d’installation ou d’utilisation nécessitant une réponse privée, contactez [support@hopecat.dpdns.org](mailto:support@hopecat.dpdns.org). Cette adresse sert au support des utilisateurs de JSON Atlas. Les promotions non sollicitées, l’envoi massif automatisé, le spam et les messages sans lien avec le support ne recevront pas de réponse. Pour les signalements de sécurité, consultez la [politique de sécurité](../SECURITY.md).

## Historique des étoiles

<a href="https://www.star-history.com/?repos=the-cute-cat%2Fjson-atlas&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
 </picture>
</a>

## Développement et licence

Pour le développement navigateur, exécutez `npm ci` puis `npm run dev`. Pour le bureau, installez les prérequis du [guide de contribution](../CONTRIBUTING.md) et exécutez `npm run desktop:dev`. Consultez [Releases](https://github.com/The-cute-cat/json-atlas/releases) pour les versions publiées et le [journal des modifications](../CHANGELOG.md) pour l’historique complet. JSON Atlas est distribué sous licence [Apache-2.0](../LICENSE). Copyright © 2026 The_cute_cat et contributeurs.
