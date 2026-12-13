# JSON Atlas

[English](../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md)

**Explorez JSON et JSONL niveau par niveau dans une arborescence interactive.**

JSON Atlas est une application libre et gratuite qui lit et modifie des fichiers locaux JSON, JSONL et NDJSON. Développez des réponses d’API et des fichiers de configuration, recherchez des clés ou des valeurs et modifiez le texte source dans la vue IDE. L’analyse, l’indexation et la recherche s’exécutent sur votre appareil.

[Site du projet](https://the-cute-cat.github.io/json-atlas/) · [Essayer dans le navigateur](https://the-cute-cat.github.io/json-atlas/app.html) · [Télécharger l’application de bureau](https://github.com/The-cute-cat/json-atlas/releases) · [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD) · [Signaler un problème](https://github.com/The-cute-cat/json-atlas/issues/new/choose)

![Exemple de réponse d’API affichée dans l’arborescence de JSON Atlas](../assets/screenshots/hero.png)

## Installation

Sous Windows 10 et 11 en 64 bits, choisissez le programme d’installation EXE ou MSI. Microsoft Edge WebView2 est requis. Une version portable et une version navigateur sont également disponibles. Le fichier HTML autonome fonctionne hors ligne. Le [guide d’installation](../README.md#install) détaille les options Windows et la préversion destinée aux Mac équipés d’une puce Apple sous macOS 15 ou ultérieur.

La version stable est également disponible sur le [Microsoft Store](https://apps.microsoft.com/detail/9NXP62ZFCJXD), qui fournit les mises à jour.

L’application de bureau Linux x86_64 est officiellement prise en charge à partir de la version stable 0.6.0. Les distributions et formats de paquets pris en charge figurent dans le [guide d’installation](../README.md#install).

La prise en charge officielle des extensions JSON Atlas Local pour **VS Code** et **IntelliJ Platform** est prévue dans une prochaine version stable. Les préversions sont disponibles sur [GitHub Releases](https://github.com/The-cute-cat/json-atlas/releases). Consultez les instructions d’installation pour [VS Code](../extensions/vscode/README.md) et [IntelliJ Platform](../extensions/intellij/README.md).

Au premier lancement, l’application utilise la première langue compatible dans votre liste de préférences. Elle prend en charge l’anglais et le chinois simplifié. Si aucune langue ne correspond, elle utilise l’anglais. Vous pouvez changer la langue dans **Settings → Appearance and view → Interface language**, puis rouvrir l’application ou actualiser la page. Dans l’application de bureau, ouvrez les paramètres via **Affichage → Paramètres**. Utilisez **Fichier → Enregistrer** ou **Enregistrer sous**, et **Affichage → Rechercher**.

## Prise en main

1. Déposez un fichier dans l’application ou ouvrez-le avec Ctrl/⌘+O. Les fichiers JSONL s’ouvrent à raison d’un enregistrement par ligne.
2. Cliquez sur la flèche à côté d’un nœud pour le développer. Faites glisser le fond ou utilisez la molette pour vous déplacer. Maintenez Ctrl/⌘ en utilisant la molette pour zoomer. Changez de fichier dans la barre latérale.
3. Appuyez sur Ctrl/⌘+F pour ouvrir la recherche avancée. Ses options couvrent le respect de la casse, les mots entiers, les expressions régulières et la recherche limitée à la branche sélectionnée.
4. Appuyez sur Ctrl/⌘+N pour créer un document JSON vide. Sélectionnez un objet ou un tableau et cliquez sur **+** pour ajouter un enfant ou un élément. Les modifications appliquées dans les nouveaux documents sont conservées comme brouillons et peuvent être récupérées au redémarrage.

## Modification et enregistrement

Le menu contextuel de l’arborescence permet de modifier une valeur ou de copier un contenu ou un chemin. Les modèles permettent de réutiliser les règles de visibilité et l’état de l’arborescence. La vue IDE offre la numérotation des lignes, la coloration syntaxique et le repli du code. Appuyez sur Ctrl/⌘+Z pour annuler ou sur Ctrl/⌘+Shift+Z pour rétablir une modification.

Enregistrez avec Ctrl/⌘+S ou enregistrez une copie avec Ctrl/⌘+Shift+S. Si le fichier d’origine a changé sur le disque, la version de bureau permet de conserver vos modifications dans un autre fichier. L’édition de JSONL dans l’arborescence exporte les enregistrements valides. Utilisez **Enregistrer sous** pour conserver le fichier original lorsque des lignes ont été ignorées à l’ouverture.

La version web propose aussi les menus **File**, **Edit**, **View** et **Help** en haut de la page. Pour les fichiers JSON compatibles avec le mode de conception, **More → Export data classes…** permet de prévisualiser, copier et enregistrer des modèles pour Java, Kotlin, TypeScript, C#, Python, Go et Rust.

## Fichiers volumineux

Réglez le seuil dans **Paramètres → Performances et mémoire → Seuil des fichiers volumineux**.

Le seuil est réglable sur 32, 64, 128 ou 256 Mo. La valeur par défaut est de 64 Mo. Jusqu’à ce seuil, les fichiers sont traités en mémoire. Au-delà, l’application de bureau construit un index sur disque et charge les données par pages en lecture seule. La version navigateur refuse d’ouvrir ces fichiers.

Les branches qui contiennent de nombreux éléments se développent par pages. Dans les grandes arborescences en mémoire, le navigateur diffère le rendu des nœuds hors écran. Dans les arborescences indexées, les feuilles éloignées sont temporairement remplacées par des espaces réservés, puis restaurées lorsqu’on s’en rapproche.

Consultez le [guide des fichiers volumineux](guides/large-files.md) (en anglais) pour comprendre la pagination, réutiliser les index et gérer la mémoire.

## Historique des étoiles

<a href="https://www.star-history.com/?repos=the-cute-cat%2Fjson-atlas&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=the-cute-cat/json-atlas&type=date&legend=top-left" />
 </picture>
</a>

## Développement et licence

Pour travailler sur la version web, exécutez `npm ci`, puis `npm run dev`. Le [guide de contribution](../CONTRIBUTING.md) décrit la configuration et les tests de l’application de bureau. Les nouveautés figurent dans le [journal des modifications](../CHANGELOG.md).

JSON Atlas est distribué sous licence [Apache-2.0](../LICENSE).
