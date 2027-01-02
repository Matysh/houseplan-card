const en = {
  unsaved: 'Unsaved changes',
  commonColor: 'Overall color', allWindows: 'Apply to all windows in this space', allDoors: 'Apply to all doors in this space',
  recentColors: 'Recently used colors', recentMaterials: 'Recent materials',
  title: 'Finishes', help: 'Select a surface or object on the plan.', unavailable: '3D is unavailable.',
  incompatible: 'Update the Houseplan integration to edit finishes.', inherit: 'Use space settings',
  recovery: 'Houseplan could not back up the old finishes. Check available disk space, restart Home Assistant, then reload Houseplan.',
  color: 'Color', pattern: 'Pattern', texture: 'Texture', gloss: 'Sheen', matte: 'Matte', satin: 'Satin', shiny: 'Gloss',
  angle: 'Rotation', offsetX: 'Horizontal offset', offsetY: 'Vertical offset', width: 'Width', height: 'Height',
  scale: 'Scale', joint: 'Joint width (mm)', jointColor: 'Joint color', layout: 'Layout',
  grid: 'Straight', half: 'Staggered', image: 'Image', fit: 'Fit', tile: 'Tile', cover: 'Fill', contain: 'Fit', stretch: 'Stretch',
  missing: 'Image unavailable', unsupportedImage: 'Image exceeds the gallery limit', upload: 'Upload image',
  leave: 'Save the changes to this surface?', discard: 'Discard changes', stay: 'Keep editing', close: 'Close editor',
  save: 'Save', cancel: 'Cancel', error: 'Could not save the finish.', conflict: 'The plan changed in another session.',
  reload: 'Discard draft and reload plan', unpaintable: 'This model has no editable colors.',
  floor: 'Floor', wall: 'Wall', column: 'Column', opening: 'Opening', object: 'Object', frame: 'Frame',
  wallCut: 'Wall cross-section', leaf_edge: 'Leaf edges', originalOpening: 'Original finish',
  leaf_a: 'Leaf, side A', leaf_b: 'Leaf, side B', sill: 'Sill', reveal: 'Reveals',
  facade: 'Paint the whole facade', wholeRoom: 'Paint all walls in this room', matchingOpenings: 'Apply to matching openings',
  mixed: 'Mixed finishes', replacements: 'Existing finishes to replace',
  lockRatio: 'Keep proportions', marginColor: 'Margin color', unknownMaterial: 'Material from a newer version', outside: 'Facade', additionalOpenings: '{count} more openings',
  materialNames: ['Paint', 'Plaster', 'Wallpaper', 'Tile', 'Wood', 'Brick', 'Stone', 'Concrete', 'Metal', 'Carpet', 'Custom image'],
} as const;
export type Copy = { [K in keyof typeof en]: K extends 'materialNames' ? readonly string[] : string };
const ru: Copy = {
  unsaved: 'Несохранённые изменения',
  commonColor: 'Общий цвет', allWindows: 'Применить ко всем окнам в этом пространстве', allDoors: 'Применить ко всем дверям в этом пространстве',
  recentColors: 'Недавно использованные цвета', recentMaterials: 'Недавние материалы',
  title: 'Отделка', help: 'Выберите поверхность или предмет на плане.', unavailable: '3D недоступно.',
  incompatible: 'Обновите интеграцию Houseplan, чтобы редактировать отделку.', inherit: 'Как в настройках пространства',
  recovery: 'Не удалось сохранить копию прежней отделки. Проверьте свободное место, перезапустите Home Assistant и обновите страницу Houseplan.',
  color: 'Цвет', pattern: 'Рисунок', texture: 'Фактура', gloss: 'Блеск', matte: 'Матовый', satin: 'Полуматовый', shiny: 'Глянцевый',
  angle: 'Поворот', offsetX: 'Сдвиг по горизонтали', offsetY: 'Сдвиг по вертикали', width: 'Ширина', height: 'Высота',
  scale: 'Масштаб', joint: 'Ширина шва (мм)', jointColor: 'Цвет шва', layout: 'Раскладка',
  grid: 'Ровная', half: 'Со смещением', image: 'Изображение', fit: 'Размещение', tile: 'Замостить',
  cover: 'Заполнить', contain: 'Вписать', stretch: 'Растянуть', missing: 'Изображение недоступно',
  unsupportedImage: 'Изображение превышает лимит галереи', upload: 'Загрузить изображение',
  leave: 'Сохранить изменения текущей поверхности?', discard: 'Сбросить', stay: 'Остаться', close: 'Закрыть редактор',
  save: 'Сохранить', cancel: 'Отмена', error: 'Не удалось сохранить отделку.', conflict: 'План изменился в другом сеансе.',
  reload: 'Отбросить черновик и загрузить план', unpaintable: 'У этой модели нельзя поменять цвет.',
  floor: 'Пол', wall: 'Стена', column: 'Колонна', opening: 'Проём', object: 'Предмет', frame: 'Рама или коробка',
  wallCut: 'Срез стен', leaf_edge: 'Торцы полотна', originalOpening: 'Исходная отделка',
  leaf_a: 'Полотно, сторона А', leaf_b: 'Полотно, сторона Б', sill: 'Подоконник', reveal: 'Откосы',
  facade: 'Покрасить весь фасад', wholeRoom: 'Покрасить все стены в комнате', matchingOpenings: 'Применить к таким же проёмам',
  mixed: 'Разная отделка', replacements: 'Будет заменена отделка',
  lockRatio: 'Сохранять пропорции', marginColor: 'Цвет полей', unknownMaterial: 'Материал из более новой версии', outside: 'Фасад', additionalOpenings: 'Ещё {count}',
  materialNames: ['Краска', 'Штукатурка', 'Обои', 'Плитка', 'Дерево', 'Кирпич', 'Камень', 'Бетон', 'Металл', 'Ковролин', 'Своё изображение'],
};

const de: Copy = {
  unsaved: 'Ungespeicherte Änderungen',
  commonColor: 'Gesamtfarbe', allWindows: 'Auf alle Fenster in diesem Bereich anwenden', allDoors: 'Auf alle Türen in diesem Bereich anwenden',
  recentColors: 'Zuletzt verwendete Farben', recentMaterials: 'Zuletzt verwendete Materialien',
  title: 'Oberflächen', help: 'Wählen Sie eine Fläche oder einen Gegenstand auf dem Plan.', unavailable: 'Die 3D-Ansicht ist nicht verfügbar.',
  incompatible: 'Aktualisieren Sie die Houseplan-Integration, um Oberflächen zu bearbeiten.', inherit: 'Raumeinstellungen übernehmen',
  recovery: 'Houseplan konnte die bisherigen Oberflächen nicht sichern. Prüfen Sie den freien Speicherplatz, starten Sie Home Assistant neu und laden Sie Houseplan erneut.',
  color: 'Farbe', pattern: 'Muster', texture: 'Textur', gloss: 'Glanz', matte: 'Matt', satin: 'Seidenmatt', shiny: 'Glänzend',
  angle: 'Drehung', offsetX: 'Horizontaler Versatz', offsetY: 'Vertikaler Versatz', width: 'Breite', height: 'Höhe',
  scale: 'Maßstab', joint: 'Fugenbreite (mm)', jointColor: 'Fugenfarbe', layout: 'Verlegung',
  grid: 'Gerade', half: 'Versetzt', image: 'Bild', fit: 'Anpassung', tile: 'Kacheln', cover: 'Ausfüllen', contain: 'Einpassen', stretch: 'Strecken',
  missing: 'Bild nicht verfügbar', unsupportedImage: 'Das Bild überschreitet das Galerielimit', upload: 'Bild hochladen',
  leave: 'Änderungen an dieser Fläche speichern?', discard: 'Änderungen verwerfen', stay: 'Weiter bearbeiten', close: 'Editor schließen',
  save: 'Speichern', cancel: 'Abbrechen', error: 'Die Oberfläche konnte nicht gespeichert werden.', conflict: 'Der Plan wurde in einer anderen Sitzung geändert.',
  reload: 'Entwurf verwerfen und Plan neu laden', unpaintable: 'Dieses Modell hat keine bearbeitbaren Farben.',
  floor: 'Boden', wall: 'Wand', column: 'Säule', opening: 'Öffnung', object: 'Gegenstand', frame: 'Rahmen',
  wallCut: 'Wandschnitt', leaf_edge: 'Blattkanten', originalOpening: 'Ursprüngliche Oberfläche',
  leaf_a: 'Flügel, Seite A', leaf_b: 'Flügel, Seite B', sill: 'Fensterbank', reveal: 'Laibung',
  facade: 'Ganze Fassade gestalten', wholeRoom: 'Alle Wände dieses Raums gestalten', matchingOpenings: 'Auf gleichartige Öffnungen anwenden',
  mixed: 'Unterschiedliche Oberflächen', replacements: 'Vorhandene Oberflächen werden ersetzt',
  lockRatio: 'Proportionen beibehalten', marginColor: 'Randfarbe', unknownMaterial: 'Material aus einer neueren Version', outside: 'Fassade', additionalOpenings: '{count} weitere Öffnungen',
  materialNames: ['Farbe', 'Putz', 'Tapete', 'Fliesen', 'Holz', 'Ziegel', 'Stein', 'Beton', 'Metall', 'Teppich', 'Eigenes Bild'],
};
const fr: Copy = {
  unsaved: 'Modifications non enregistrées',
  commonColor: 'Couleur générale', allWindows: 'Appliquer à toutes les fenêtres de cet espace', allDoors: 'Appliquer à toutes les portes de cet espace',
  recentColors: 'Couleurs récentes', recentMaterials: 'Matériaux récents',
  title: 'Finitions', help: 'Sélectionnez une surface ou un objet sur le plan.', unavailable: 'La vue 3D est indisponible.',
  incompatible: 'Mettez à jour l’intégration Houseplan pour modifier les finitions.', inherit: 'Utiliser les réglages de l’espace',
  recovery: 'Houseplan n’a pas pu sauvegarder les anciennes finitions. Vérifiez l’espace disque disponible, redémarrez Home Assistant, puis rechargez Houseplan.',
  color: 'Couleur', pattern: 'Motif', texture: 'Texture', gloss: 'Brillance', matte: 'Mat', satin: 'Satiné', shiny: 'Brillant',
  angle: 'Rotation', offsetX: 'Décalage horizontal', offsetY: 'Décalage vertical', width: 'Largeur', height: 'Hauteur',
  scale: 'Échelle', joint: 'Largeur des joints (mm)', jointColor: 'Couleur des joints', layout: 'Disposition',
  grid: 'Alignée', half: 'Décalée', image: 'Image', fit: 'Ajustement', tile: 'Répéter', cover: 'Remplir', contain: 'Ajuster', stretch: 'Étirer',
  missing: 'Image indisponible', unsupportedImage: 'L’image dépasse la limite de la galerie', upload: 'Importer une image',
  leave: 'Enregistrer les modifications de cette surface ?', discard: 'Ignorer les modifications', stay: 'Continuer', close: 'Fermer l’éditeur',
  save: 'Enregistrer', cancel: 'Annuler', error: 'La finition n’a pas pu être enregistrée.', conflict: 'Le plan a changé dans une autre session.',
  reload: 'Abandonner le brouillon et recharger le plan', unpaintable: 'Les couleurs de ce modèle ne sont pas modifiables.',
  floor: 'Sol', wall: 'Mur', column: 'Colonne', opening: 'Ouverture', object: 'Objet', frame: 'Cadre',
  wallCut: 'Coupe des murs', leaf_edge: 'Chants du battant', originalOpening: 'Finition initiale',
  leaf_a: 'Battant, face A', leaf_b: 'Battant, face B', sill: 'Appui de fenêtre', reveal: 'Tableaux',
  facade: 'Appliquer à toute la façade', wholeRoom: 'Appliquer à tous les murs de la pièce', matchingOpenings: 'Appliquer aux ouvertures du même type',
  mixed: 'Finitions différentes', replacements: 'Finitions à remplacer',
  lockRatio: 'Conserver les proportions', marginColor: 'Couleur des marges', unknownMaterial: 'Matériau d’une version plus récente', outside: 'Façade', additionalOpenings: '{count} autres ouvertures',
  materialNames: ['Peinture', 'Enduit', 'Papier peint', 'Carrelage', 'Bois', 'Brique', 'Pierre', 'Béton', 'Métal', 'Moquette', 'Image personnalisée'],
};
const es: Copy = {
  unsaved: 'Cambios sin guardar',
  commonColor: 'Color general', allWindows: 'Aplicar a todas las ventanas de este espacio', allDoors: 'Aplicar a todas las puertas de este espacio',
  recentColors: 'Colores recientes', recentMaterials: 'Materiales recientes',
  title: 'Acabados', help: 'Selecciona una superficie o un objeto en el plano.', unavailable: 'La vista 3D no está disponible.',
  incompatible: 'Actualiza la integración Houseplan para editar los acabados.', inherit: 'Usar los ajustes del espacio',
  recovery: 'Houseplan no pudo guardar una copia de los acabados anteriores. Comprueba el espacio disponible, reinicia Home Assistant y vuelve a cargar Houseplan.',
  color: 'Color', pattern: 'Diseño', texture: 'Textura', gloss: 'Brillo', matte: 'Mate', satin: 'Satinado', shiny: 'Brillante',
  angle: 'Rotación', offsetX: 'Desplazamiento horizontal', offsetY: 'Desplazamiento vertical', width: 'Anchura', height: 'Altura',
  scale: 'Escala', joint: 'Anchura de junta (mm)', jointColor: 'Color de las juntas', layout: 'Colocación',
  grid: 'Alineada', half: 'Desplazada', image: 'Imagen', fit: 'Ajuste', tile: 'Repetir', cover: 'Rellenar', contain: 'Encajar', stretch: 'Estirar',
  missing: 'Imagen no disponible', unsupportedImage: 'La imagen supera el límite de la galería', upload: 'Subir imagen',
  leave: '¿Guardar los cambios de esta superficie?', discard: 'Descartar cambios', stay: 'Seguir editando', close: 'Cerrar el editor',
  save: 'Guardar', cancel: 'Cancelar', error: 'No se pudo guardar el acabado.', conflict: 'El plano ha cambiado en otra sesión.',
  reload: 'Descartar el borrador y recargar el plano', unpaintable: 'Este modelo no tiene colores editables.',
  floor: 'Suelo', wall: 'Pared', column: 'Columna', opening: 'Hueco', object: 'Objeto', frame: 'Marco',
  wallCut: 'Sección de muros', leaf_edge: 'Cantos de la hoja', originalOpening: 'Acabado original',
  leaf_a: 'Hoja, lado A', leaf_b: 'Hoja, lado B', sill: 'Alféizar', reveal: 'Jambas',
  facade: 'Aplicar a toda la fachada', wholeRoom: 'Aplicar a todas las paredes de la habitación', matchingOpenings: 'Aplicar a huecos del mismo tipo',
  mixed: 'Acabados diferentes', replacements: 'Acabados que se sustituirán',
  lockRatio: 'Mantener las proporciones', marginColor: 'Color de los márgenes', unknownMaterial: 'Material de una versión posterior', outside: 'Fachada', additionalOpenings: '{count} huecos más',
  materialNames: ['Pintura', 'Yeso', 'Papel pintado', 'Baldosa', 'Madera', 'Ladrillo', 'Piedra', 'Hormigón', 'Metal', 'Moqueta', 'Imagen propia'],
};
const nl: Copy = {
  unsaved: 'Niet-opgeslagen wijzigingen',
  commonColor: 'Algemene kleur', allWindows: 'Toepassen op alle ramen in deze ruimte', allDoors: 'Toepassen op alle deuren in deze ruimte',
  recentColors: 'Recente kleuren', recentMaterials: 'Recente materialen',
  title: 'Afwerking', help: 'Selecteer een oppervlak of voorwerp op de plattegrond.', unavailable: 'De 3D-weergave is niet beschikbaar.',
  incompatible: 'Werk de Houseplan-integratie bij om afwerkingen te bewerken.', inherit: 'Ruimte-instellingen gebruiken',
  recovery: 'Houseplan kon geen reservekopie van de oude afwerkingen maken. Controleer de vrije schijfruimte, start Home Assistant opnieuw en laad Houseplan opnieuw.',
  color: 'Kleur', pattern: 'Patroon', texture: 'Textuur', gloss: 'Glans', matte: 'Mat', satin: 'Zijdeglans', shiny: 'Glanzend',
  angle: 'Rotatie', offsetX: 'Horizontale verschuiving', offsetY: 'Verticale verschuiving', width: 'Breedte', height: 'Hoogte',
  scale: 'Schaal', joint: 'Voegbreedte (mm)', jointColor: 'Voegkleur', layout: 'Legpatroon',
  grid: 'Recht', half: 'Versprongen', image: 'Afbeelding', fit: 'Aanpassen', tile: 'Herhalen', cover: 'Vullen', contain: 'Passend maken', stretch: 'Uitrekken',
  missing: 'Afbeelding niet beschikbaar', unsupportedImage: 'De afbeelding overschrijdt de galerijlimiet', upload: 'Afbeelding uploaden',
  leave: 'Wijzigingen aan dit oppervlak opslaan?', discard: 'Wijzigingen verwerpen', stay: 'Verder bewerken', close: 'Editor sluiten',
  save: 'Opslaan', cancel: 'Annuleren', error: 'De afwerking kon niet worden opgeslagen.', conflict: 'De plattegrond is gewijzigd in een andere sessie.',
  reload: 'Concept verwerpen en plattegrond opnieuw laden', unpaintable: 'Dit model heeft geen bewerkbare kleuren.',
  floor: 'Vloer', wall: 'Wand', column: 'Kolom', opening: 'Opening', object: 'Voorwerp', frame: 'Kozijn',
  wallCut: 'Wanddoorsnede', leaf_edge: 'Bladranden', originalOpening: 'Oorspronkelijke afwerking',
  leaf_a: 'Deur- of raamblad, zijde A', leaf_b: 'Deur- of raamblad, zijde B', sill: 'Vensterbank', reveal: 'Dagkanten',
  facade: 'Hele gevel afwerken', wholeRoom: 'Alle wanden in deze kamer afwerken', matchingOpenings: 'Toepassen op hetzelfde type opening',
  mixed: 'Verschillende afwerkingen', replacements: 'Afwerkingen die worden vervangen',
  lockRatio: 'Verhoudingen behouden', marginColor: 'Margekleur', unknownMaterial: 'Materiaal uit een nieuwere versie', outside: 'Gevel', additionalOpenings: 'Nog {count} openingen',
  materialNames: ['Verf', 'Pleister', 'Behang', 'Tegels', 'Hout', 'Baksteen', 'Steen', 'Beton', 'Metaal', 'Tapijt', 'Eigen afbeelding'],
};
const tr: Copy = {
  unsaved: 'Kaydedilmemiş değişiklikler',
  commonColor: 'Genel renk', allWindows: 'Bu alandaki tüm pencerelere uygula', allDoors: 'Bu alandaki tüm kapılara uygula',
  recentColors: 'Son kullanılan renkler', recentMaterials: 'Son kullanılan malzemeler',
  title: 'Kaplamalar', help: 'Planda bir yüzey veya nesne seçin.', unavailable: '3B görünüm kullanılamıyor.',
  incompatible: 'Yüzeyleri düzenlemek için Houseplan entegrasyonunu güncelleyin.', inherit: 'Mekân ayarlarını kullan',
  recovery: 'Houseplan eski kaplamaları yedekleyemedi. Boş disk alanını kontrol edin, Home Assistant’ı yeniden başlatın ve Houseplan’ı yeniden yükleyin.',
  color: 'Renk', pattern: 'Desen', texture: 'Doku', gloss: 'Parlaklık', matte: 'Mat', satin: 'Saten', shiny: 'Parlak',
  angle: 'Döndürme', offsetX: 'Yatay kaydırma', offsetY: 'Dikey kaydırma', width: 'Genişlik', height: 'Yükseklik',
  scale: 'Ölçek', joint: 'Derz genişliği (mm)', jointColor: 'Derz rengi', layout: 'Döşeme düzeni',
  grid: 'Düz', half: 'Şaşırtmalı', image: 'Resim', fit: 'Yerleştirme', tile: 'Döşe', cover: 'Doldur', contain: 'Sığdır', stretch: 'Uzat',
  missing: 'Resim kullanılamıyor', unsupportedImage: 'Resim galeri sınırını aşıyor', upload: 'Resim yükle',
  leave: 'Bu yüzeydeki değişiklikler kaydedilsin mi?', discard: 'Değişiklikleri at', stay: 'Düzenlemeye devam et', close: 'Düzenleyiciyi kapat',
  save: 'Kaydet', cancel: 'İptal', error: 'Yüzey kaydedilemedi.', conflict: 'Plan başka bir oturumda değiştirildi.',
  reload: 'Taslağı at ve planı yeniden yükle', unpaintable: 'Bu modelin düzenlenebilir rengi yok.',
  floor: 'Zemin', wall: 'Duvar', column: 'Sütun', opening: 'Açıklık', object: 'Nesne', frame: 'Çerçeve',
  wallCut: 'Duvar kesiti', leaf_edge: 'Kanat kenarları', originalOpening: 'Orijinal kaplama',
  leaf_a: 'Kanat, A yüzü', leaf_b: 'Kanat, B yüzü', sill: 'Pencere denizliği', reveal: 'Söveler',
  facade: 'Tüm cepheye uygula', wholeRoom: 'Odanın tüm duvarlarına uygula', matchingOpenings: 'Aynı tür açıklıklara uygula',
  mixed: 'Farklı yüzeyler', replacements: 'Değiştirilecek kaplamalar',
  lockRatio: 'Oranları koru', marginColor: 'Kenar boşluğu rengi', unknownMaterial: 'Daha yeni bir sürümden malzeme', outside: 'Cephe', additionalOpenings: '{count} açıklık daha',
  materialNames: ['Boya', 'Sıva', 'Duvar kâğıdı', 'Fayans', 'Ahşap', 'Tuğla', 'Taş', 'Beton', 'Metal', 'Halı', 'Özel resim'],
};

const locales: Record<string, Copy> = { en, ru, de, fr, es, nl, tr };
export function paintCopy(language: string): Copy { return locales[language] ?? en; }

const variants = ['smooth', 'fine', 'decorative', 'plain', 'stripe', 'pattern', 'square', 'subway', 'hexagon',
  'board', 'herringbone', 'laminate', 'standard', 'marble', 'rough', 'brushed', 'short-pile', 'facing', 'handmade', 'aged', 'smoked', 'linen'] as const;
const variantLabels: Record<string, readonly string[]> = {
  en: ['Smooth', 'Fine', 'Decorative', 'Plain', 'Striped', 'Patterned', 'Square', 'Subway', 'Hexagonal', 'Plank',
    'Herringbone', 'Laminate', 'Standard', 'Marble', 'Rough', 'Brushed', 'Short pile', 'Facing', 'Handmade', 'Aged', 'Dark clinker', 'Linen'],
  ru: ['Гладкий', 'Мелкий', 'Декоративный', 'Под покраску', 'Полосы', 'Узор', 'Квадрат', 'Кабанчик', 'Шестигранник',
    'Доска', 'Ёлочка', 'Ламинат', 'Классический', 'Мрамор', 'Грубый', 'Шлифованный', 'Короткий ворс', 'Облицовочный', 'Ручная формовка', 'Состаренный', 'Тёмный клинкер', 'Лён'],
  de: ['Glatt', 'Fein', 'Dekorativ', 'Einfarbig', 'Gestreift', 'Gemustert', 'Quadratisch', 'Metro', 'Sechseckig',
    'Dielen', 'Fischgrät', 'Laminat', 'Standard', 'Marmor', 'Rau', 'Gebürstet', 'Kurzflor', 'Verblender', 'Handstrich', 'Gealtert', 'Dunkler Klinker', 'Leinen'],
  fr: ['Lisse', 'Fin', 'Décoratif', 'Uni', 'Rayé', 'À motifs', 'Carré', 'Métro', 'Hexagonal', 'Lames',
    'Chevrons', 'Stratifié', 'Standard', 'Marbre', 'Rugueux', 'Brossé', 'Poils courts', 'Parement', 'Moulé main', 'Vieilli', 'Clinker foncé', 'Lin'],
  es: ['Liso', 'Fino', 'Decorativo', 'Liso para pintar', 'Rayas', 'Estampado', 'Cuadrado', 'Metro', 'Hexagonal',
    'Tablas', 'Espiga', 'Laminado', 'Estándar', 'Mármol', 'Rugoso', 'Cepillado', 'Pelo corto', 'Cara vista', 'Artesanal', 'Envejecido', 'Clínker oscuro', 'Lino'],
  nl: ['Glad', 'Fijn', 'Decoratief', 'Effen', 'Gestreept', 'Met patroon', 'Vierkant', 'Metro', 'Zeshoekig', 'Planken',
    'Visgraat', 'Laminaat', 'Standaard', 'Marmer', 'Ruw', 'Geborsteld', 'Laagpolig', 'Gevelsteen', 'Handvorm', 'Verouderd', 'Donkere klinker', 'Linnen'],
  tr: ['Pürüzsüz', 'İnce', 'Dekoratif', 'Düz', 'Çizgili', 'Desenli', 'Kare', 'Metro', 'Altıgen', 'Tahta',
    'Balıksırtı', 'Laminat', 'Standart', 'Mermer', 'Pürüzlü', 'Fırçalanmış', 'Kısa havlı', 'Kaplama', 'El yapımı', 'Eskitilmiş', 'Koyu klinker', 'Keten'],
};

export function variantName(language: string, value: (typeof variants)[number]): string {
  return (variantLabels[language] ?? variantLabels.en)[variants.indexOf(value)] ?? value;
}

const actions: Record<string, readonly [string, string, string]> = {
  en: ['Undo', 'Redo', 'Restore original'], ru: ['Отменить действие', 'Повторить действие', 'Вернуть исходный'],
  de: ['Rückgängig', 'Wiederholen', 'Original wiederherstellen'], fr: ['Annuler la dernière action', 'Rétablir', 'Restaurer l’original'],
  es: ['Deshacer', 'Rehacer', 'Restaurar el original'], nl: ['Ongedaan maken', 'Opnieuw', 'Oorspronkelijke kleur herstellen'],
  tr: ['Geri al', 'Yinele', 'Özgün rengi geri yükle'],
};
export function paintAction(language: string, action: 0 | 1 | 2): string {
  return (actions[language] ?? actions.en)[action];
}

const rollupNouns: Record<string, readonly [string, string]> = {
  en: ['surface', 'surfaces'], de: ['Oberfläche', 'Oberflächen'], fr: ['surface', 'surfaces'], es: ['superficie', 'superficies'],
  nl: ['oppervlak', 'oppervlakken'], tr: ['yüzey', 'yüzey'],
};

export function replacementText(language: string, quantity: number, kind: 'wall' | 'opening'): string {
  const count = new Intl.NumberFormat(language).format(quantity);
  const number = new Intl.PluralRules(language).select(quantity);
  if (language === 'ru') {
    const noun = kind === 'wall' ? number === 'one' ? 'стены' : 'стен'
      : number === 'one' ? 'проёма' : 'проёмов';
    return 'Будет заменена отделка ' + count + ' ' + noun;
  }
  const nouns = rollupNouns[language] ?? rollupNouns.en;
  return paintCopy(language).replacements + ' · ' + count + ' ' + nouns[number === 'one' ? 0 : 1];
}

const roomSides: Record<string, readonly [string, string]> = {
  en: ['Leaf facing ', 'Leaf facing outside'], ru: ['Полотно со стороны комнаты «', 'Полотно снаружи'],
  de: ['Flügel zur Raumseite ', 'Flügel zur Außenseite'], fr: ['Battant côté ', 'Battant côté extérieur'],
  es: ['Hoja hacia ', 'Hoja hacia el exterior'], nl: ['Blad aan zijde ', 'Blad aan de buitenzijde'],
  tr: ['Kanat, oda tarafı: ', 'Kanat, dış taraf'],
};

export function openingSideName(language: string, room: string | null): string {
  const names = roomSides[language] ?? roomSides.en;
  return room ? names[0] + room + (language === 'ru' ? '»' : '') : names[1];
}

export function openingGroupText(language: string, quantity: number, labels: readonly string[]): string {
  const count = new Intl.NumberFormat(language).format(quantity);
  let scope = paintCopy(language).additionalOpenings.replace('{count}', count);
  if (language === 'ru') {
    const number = new Intl.PluralRules(language).select(quantity);
    scope += ' ' + (number === 'one' ? 'проём' : number === 'few' ? 'проёма' : 'проёмов');
  }
  return new Intl.ListFormat(language).format(labels) + ' · ' + scope;
}
