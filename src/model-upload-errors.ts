import type { Lang } from './i18n';
import { lazyPropertiesCopy, type StaticCopyLang } from './i18n/properties';

const en = {
  fileType: 'Choose a .glb file. Export the model as GLB 2.0.',
  fileFormat: 'The server received a file of a different type. Export a binary GLB 2.0 and select the .glb file.',
  emptyFile: 'The file is empty. Export the model again and select the new file.',
  invalidModel: 'The model could not be read. Open the source in your 3D editor and export it again as GLB 2.0.',
  emptyGeometry: 'The model contains no usable 3D geometry. Check that the exported scene includes a 3D mesh with nonzero dimensions.',
  invalidTexture: 'An embedded texture could not be read. Replace the damaged texture with a PNG or JPEG and export again.',
  externalResources: 'The model refers to separate data or textures. Export a single GLB with the mesh and all textures embedded.',
  unsupportedModel: 'The model uses unsupported GLB features. Export a static GLB 2.0 without optional extensions.',
  meshCompression: 'This mesh compression is unsupported. Disable Draco and Meshopt when exporting the GLB.',
  textureFormat: 'This texture format is unsupported. Export with embedded PNG or JPEG textures.',
  textureAnimation: 'The model has an animated texture. Replace it with a still PNG or JPEG and export again.',
  staticModel: 'The model uses animation, a skeleton or morph targets. Export a static mesh.',
  primitiveMode: 'The model includes geometry that is not made of triangles. Export triangle surfaces and remove lines and points.',
  fileBytes: 'The file is too large{limit}. Reduce the geometry or texture sizes and export it again.',
  geometryBytes: 'The decoded mesh data is too large{limit}. Reduce the vertex count or remove unused mesh attributes.',
  attributeBytes: 'An individual mesh attribute is too large{limit}. Simplify the geometry or remove unused vertex attributes.',
  triangles: 'The model has too many triangles{limit}. Simplify the mesh and remove unnecessary copies.',
  primitives: 'The model is split into too many mesh parts{limit}. Merge parts that share a material.',
  drawPackets: 'The model requires too many rendering operations{limit}. Merge mesh parts, reuse materials and reduce layered transparent surfaces.',
  textureEdge: 'One side of a texture is too long{limit}. Resize it and export the GLB again.',
  texturePixels: 'The textures contain too many pixels in total{limit}. Reduce their resolution or use fewer textures.',
  nodeDepth: 'The scene has too many nested levels{limit}. Flatten the model’s group hierarchy before exporting.',
  modelLimit: 'The model exceeds a complexity limit. Simplify the mesh or reduce the number or resolution of its textures.',
  storageFiles: 'The decor library has reached its file limit{limit}. Remove unused files from the library and try again.',
  storageBytes: 'The decor library has reached its size limit{limit}. Remove unused files from the library and try again.',
  storage: 'There is not enough space for this file. Remove unused decor files or free space on the server.',
  disk: 'The Home Assistant disk is low on space. Free some space and upload again.',
  requestSize: 'The server refused the size of the upload request. Try a smaller GLB or check the upload limit on your proxy.',
  fileRead: 'The server could not read the file from the request. Select the GLB again and retry the upload.',
  signIn: 'Your Home Assistant session has expired. Sign in again and retry the upload.',
  access: 'Your account cannot upload decor files. Use an account with permission to edit the plan.',
  connection: 'The upload was interrupted. Check your connection to Home Assistant and try again.',
  unavailable: 'Home Assistant cannot accept uploads right now. Wait and try again.',
  server: 'Home Assistant could not save the file. Check available disk space and try again.',
  storedIntegrity: 'The server could not verify the stored copy. Ask your Home Assistant administrator to check the decor library.',
  response: 'The server did not confirm the upload. Reopen the model list and retry if the file is absent.',
  maximum: 'maximum',
  mib: 'MiB',
};

export type UploadCopyKey = keyof typeof en;
const copy: Record<StaticCopyLang, Record<UploadCopyKey, string>> = {
  en,
  ru: {
    fileType: 'Выберите файл .glb. Экспортируйте модель в формате GLB 2.0.',
    fileFormat: 'Сервер получил файл другого типа. Экспортируйте модель в бинарном формате GLB 2.0 и выберите файл .glb.',
    emptyFile: 'Файл пуст. Экспортируйте модель заново и выберите новый файл.',
    invalidModel: 'Не удалось прочитать модель. Откройте исходник в 3D-редакторе и заново экспортируйте его в GLB 2.0.',
    emptyGeometry: 'В файле нет подходящей 3D-геометрии. Проверьте, что при экспорте выбрана объёмная модель с ненулевыми размерами.',
    invalidTexture: 'Не удалось прочитать встроенную текстуру. Замените повреждённую текстуру на PNG или JPEG и повторите экспорт.',
    externalResources: 'Модель ссылается на отдельные файлы. Экспортируйте один GLB со встроенной геометрией и текстурами.',
    unsupportedModel: 'Модель использует неподдерживаемые возможности GLB. Экспортируйте статичную модель в GLB 2.0 без дополнительных расширений.',
    meshCompression: 'Сжатие геометрии не поддерживается. Отключите Draco и Meshopt при экспорте GLB.',
    textureFormat: 'Формат текстуры не поддерживается. Экспортируйте GLB со встроенными текстурами PNG или JPEG.',
    textureAnimation: 'Модель содержит анимированную текстуру. Замените её обычным PNG или JPEG и повторите экспорт.',
    staticModel: 'Модель использует анимацию, скелет или морфинг. Экспортируйте статичную геометрию.',
    primitiveMode: 'В модели есть геометрия, отличная от треугольных поверхностей. Удалите линии и точки и экспортируйте поверхности в виде треугольников.',
    fileBytes: 'Файл слишком большой{limit}. Упростите геометрию или уменьшите текстуры и повторите экспорт.',
    geometryBytes: 'Геометрия после распаковки занимает слишком много места{limit}. Сократите число вершин или уберите лишние атрибуты.',
    attributeBytes: 'Один из наборов данных вершин слишком большой{limit}. Упростите геометрию или уберите лишние атрибуты вершин.',
    triangles: 'В модели слишком много треугольников{limit}. Упростите геометрию и удалите лишние копии объектов.',
    primitives: 'Модель разбита на слишком много частей{limit}. Объедините части с одинаковыми материалами.',
    drawPackets: 'Для модели требуется слишком много операций отрисовки{limit}. Объедините части, переиспользуйте материалы и сократите число слоёв прозрачных поверхностей.',
    textureEdge: 'Одна из сторон текстуры слишком длинная{limit}. Уменьшите размер текстуры и повторите экспорт.',
    texturePixels: 'В текстурах суммарно слишком много пикселей{limit}. Уменьшите их разрешение или количество.',
    nodeDepth: 'В модели слишком много уровней вложенности{limit}. Упростите структуру групп и повторите экспорт.',
    modelLimit: 'Модель превышает лимит сложности. Упростите геометрию или уменьшите число и разрешение текстур.',
    storageFiles: 'Достигнут лимит файлов в хранилище декора{limit}. Удалите неиспользуемые файлы и повторите загрузку.',
    storageBytes: 'Достигнут лимит объёма хранилища декора{limit}. Удалите неиспользуемые файлы и повторите загрузку.',
    storage: 'Для файла не хватает места. Удалите неиспользуемые файлы декора или освободите место на сервере.',
    disk: 'На диске Home Assistant мало свободного места. Освободите место и повторите загрузку.',
    requestSize: 'Сервер отклонил запрос из-за размера загрузки. Уменьшите GLB или проверьте лимит загрузки прокси.',
    fileRead: 'Сервер не смог прочитать файл из запроса. Выберите GLB ещё раз и повторите загрузку.',
    signIn: 'Сеанс Home Assistant истёк. Войдите снова и повторите загрузку.',
    access: 'У вашей учётной записи нет права загружать файлы декора. Войдите с правами редактирования плана.',
    connection: 'Загрузка прервалась. Проверьте подключение к Home Assistant и попробуйте ещё раз.',
    unavailable: 'Home Assistant сейчас не может принять файл. Повторите загрузку немного позже.',
    server: 'Home Assistant не смог сохранить файл. Проверьте свободное место на диске и повторите загрузку.',
    storedIntegrity: 'Сервер не смог проверить сохранённую копию файла. Попросите администратора Home Assistant проверить хранилище декора.',
    response: 'Сервер не подтвердил загрузку. Откройте список моделей заново и повторите загрузку, если файла там нет.',
    maximum: 'не более',
    mib: 'МиБ',
  },
  de: {
    fileType: 'Wählen Sie eine .glb-Datei. Exportieren Sie das Modell als GLB 2.0.',
    fileFormat: 'Der Server hat einen anderen Dateityp erhalten. Exportieren Sie als binäre GLB 2.0 und wählen Sie die .glb-Datei aus.',
    emptyFile: 'Die Datei ist leer. Exportieren Sie das Modell erneut und wählen Sie die neue Datei.',
    invalidModel: 'Das Modell konnte nicht gelesen werden. Öffnen Sie die Quelldatei im 3D-Editor und exportieren Sie sie erneut als GLB 2.0.',
    emptyGeometry: 'Die Datei enthält keine verwendbare 3D-Geometrie. Exportieren Sie ein räumliches Netz mit Abmessungen größer als null.',
    invalidTexture: 'Eine eingebettete Textur konnte nicht gelesen werden. Ersetzen Sie sie durch eine PNG- oder JPEG-Datei und exportieren Sie erneut.',
    externalResources: 'Das Modell verweist auf separate Dateien. Exportieren Sie eine einzelne GLB mit eingebetteter Geometrie und Texturen.',
    unsupportedModel: 'Das Modell verwendet nicht unterstützte GLB-Funktionen. Exportieren Sie eine statische GLB 2.0 ohne zusätzliche Erweiterungen.',
    meshCompression: 'Diese Netzkomprimierung wird nicht unterstützt. Deaktivieren Sie Draco und Meshopt beim GLB-Export.',
    textureFormat: 'Dieses Texturformat wird nicht unterstützt. Exportieren Sie mit eingebetteten PNG- oder JPEG-Texturen.',
    textureAnimation: 'Das Modell enthält eine animierte Textur. Ersetzen Sie sie durch eine statische PNG- oder JPEG-Datei und exportieren Sie erneut.',
    staticModel: 'Das Modell verwendet Animationen, ein Skelett oder Morph-Ziele. Exportieren Sie ein statisches Netz.',
    primitiveMode: 'Das Modell enthält andere Geometrie als Dreiecksflächen. Entfernen Sie Linien und Punkte und exportieren Sie Dreiecksflächen.',
    fileBytes: 'Die Datei ist zu groß{limit}. Vereinfachen Sie die Geometrie oder verkleinern Sie die Texturen und exportieren Sie erneut.',
    geometryBytes: 'Die dekodierten Netzdaten sind zu groß{limit}. Reduzieren Sie die Anzahl der Scheitelpunkte oder entfernen Sie ungenutzte Attribute.',
    attributeBytes: 'Ein Netzattribut ist zu groß{limit}. Vereinfachen Sie die Geometrie oder entfernen Sie ungenutzte Scheitelpunktattribute.',
    triangles: 'Das Modell hat zu viele Dreiecke{limit}. Vereinfachen Sie das Netz und entfernen Sie überflüssige Kopien.',
    primitives: 'Das Modell besteht aus zu vielen Teilen{limit}. Fassen Sie Teile mit demselben Material zusammen.',
    drawPackets: 'Das Modell benötigt zu viele Zeichenoperationen{limit}. Fassen Sie Teile zusammen, verwenden Sie Materialien mehrfach und reduzieren Sie transparente Schichten.',
    textureEdge: 'Eine Seite einer Textur ist zu lang{limit}. Verkleinern Sie die Textur und exportieren Sie die GLB erneut.',
    texturePixels: 'Die Texturen enthalten insgesamt zu viele Pixel{limit}. Reduzieren Sie die Auflösung oder die Anzahl der Texturen.',
    nodeDepth: 'Die Szene hat zu viele verschachtelte Ebenen{limit}. Vereinfachen Sie die Gruppenstruktur vor dem Export.',
    modelLimit: 'Das Modell überschreitet eine Komplexitätsgrenze. Vereinfachen Sie die Geometrie oder reduzieren Sie die Anzahl oder Auflösung der Texturen.',
    storageFiles: 'Die Dekorbibliothek hat ihr Dateilimit erreicht{limit}. Entfernen Sie ungenutzte Dateien und versuchen Sie es erneut.',
    storageBytes: 'Die Dekorbibliothek hat ihr Größenlimit erreicht{limit}. Entfernen Sie ungenutzte Dateien und versuchen Sie es erneut.',
    storage: 'Für die Datei ist nicht genug Platz. Entfernen Sie ungenutzte Dekordateien oder geben Sie Speicherplatz auf dem Server frei.',
    disk: 'Auf dem Home-Assistant-Datenträger ist wenig Platz frei. Geben Sie Speicherplatz frei und laden Sie die Datei erneut hoch.',
    requestSize: 'Der Server hat die Anfrage wegen ihrer Größe abgelehnt. Verwenden Sie eine kleinere GLB oder prüfen Sie das Upload-Limit des Proxys.',
    fileRead: 'Der Server konnte die Datei aus der Anfrage nicht lesen. Wählen Sie die GLB erneut aus und laden Sie sie hoch.',
    signIn: 'Ihre Home-Assistant-Sitzung ist abgelaufen. Melden Sie sich erneut an und laden Sie die Datei hoch.',
    access: 'Ihr Konto darf keine Dekordateien hochladen. Verwenden Sie ein Konto mit Bearbeitungsrechten für den Plan.',
    connection: 'Der Upload wurde unterbrochen. Prüfen Sie die Verbindung zu Home Assistant und versuchen Sie es erneut.',
    unavailable: 'Home Assistant kann gerade keine Uploads annehmen. Versuchen Sie es später erneut.',
    server: 'Home Assistant konnte die Datei nicht speichern. Prüfen Sie den freien Speicherplatz und versuchen Sie es erneut.',
    storedIntegrity: 'Der Server konnte die gespeicherte Kopie nicht prüfen. Bitten Sie Ihre Home-Assistant-Administration, die Dekorbibliothek zu prüfen.',
    response: 'Der Server hat den Upload nicht bestätigt. Öffnen Sie die Modellliste erneut und wiederholen Sie den Upload, wenn die Datei fehlt.',
    maximum: 'maximal',
    mib: 'MiB',
  },
  fr: {
    fileType: 'Sélectionnez un fichier .glb. Exportez le modèle au format GLB 2.0.',
    fileFormat: 'Le serveur a reçu un autre type de fichier. Exportez au format binaire GLB 2.0 et sélectionnez le fichier .glb.',
    emptyFile: 'Le fichier est vide. Exportez de nouveau le modèle et sélectionnez le nouveau fichier.',
    invalidModel: 'Le modèle est illisible. Ouvrez le fichier source dans votre éditeur 3D et exportez-le de nouveau au format GLB 2.0.',
    emptyGeometry: 'Le fichier ne contient pas de géométrie 3D utilisable. Vérifiez que la scène exportée contient un maillage 3D de dimensions non nulles.',
    invalidTexture: 'Une texture intégrée est illisible. Remplacez-la par un PNG ou un JPEG et exportez de nouveau le modèle.',
    externalResources: 'Le modèle dépend de fichiers distincts. Exportez un seul GLB contenant la géométrie et toutes les textures.',
    unsupportedModel: 'Le modèle utilise des fonctions GLB non prises en charge. Exportez un GLB 2.0 statique sans extensions supplémentaires.',
    meshCompression: 'Cette compression du maillage n’est pas prise en charge. Désactivez Draco et Meshopt lors de l’export GLB.',
    textureFormat: 'Ce format de texture n’est pas pris en charge. Exportez avec des textures PNG ou JPEG intégrées.',
    textureAnimation: 'Le modèle contient une texture animée. Remplacez-la par un PNG ou JPEG fixe et exportez de nouveau le modèle.',
    staticModel: 'Le modèle utilise une animation, un squelette ou des cibles de morphing. Exportez un maillage statique.',
    primitiveMode: 'Le modèle contient une géométrie autre que des surfaces triangulaires. Supprimez les lignes et les points, puis exportez des triangles.',
    fileBytes: 'Le fichier est trop volumineux{limit}. Simplifiez la géométrie ou réduisez les textures puis exportez-le de nouveau.',
    geometryBytes: 'La géométrie décodée est trop volumineuse{limit}. Réduisez le nombre de sommets ou retirez les attributs inutilisés.',
    attributeBytes: 'Un attribut du maillage est trop volumineux{limit}. Simplifiez la géométrie ou retirez les attributs de sommet inutilisés.',
    triangles: 'Le modèle contient trop de triangles{limit}. Simplifiez le maillage et retirez les copies inutiles.',
    primitives: 'Le modèle est divisé en trop de parties{limit}. Fusionnez les parties qui utilisent le même matériau.',
    drawPackets: 'Le modèle demande trop d’opérations de rendu{limit}. Fusionnez les parties, réutilisez les matériaux et réduisez les couches transparentes.',
    textureEdge: 'Un côté d’une texture est trop long{limit}. Redimensionnez la texture et exportez de nouveau le GLB.',
    texturePixels: 'Les textures contiennent trop de pixels au total{limit}. Réduisez leur résolution ou leur nombre.',
    nodeDepth: 'La scène contient trop de niveaux imbriqués{limit}. Simplifiez la hiérarchie des groupes avant l’export.',
    modelLimit: 'Le modèle dépasse une limite de complexité. Simplifiez le maillage ou réduisez le nombre ou la résolution des textures.',
    storageFiles: 'La bibliothèque de décoration a atteint sa limite de fichiers{limit}. Supprimez les fichiers inutilisés et réessayez.',
    storageBytes: 'La bibliothèque de décoration a atteint sa limite de taille{limit}. Supprimez les fichiers inutilisés et réessayez.',
    storage: 'L’espace est insuffisant pour ce fichier. Supprimez les fichiers de décoration inutilisés ou libérez de l’espace sur le serveur.',
    disk: 'Il reste peu d’espace sur le disque de Home Assistant. Libérez de l’espace et réessayez.',
    requestSize: 'Le serveur a refusé la taille de l’envoi. Essayez un GLB plus petit ou vérifiez la limite d’envoi du proxy.',
    fileRead: 'Le serveur n’a pas pu lire le fichier transmis. Sélectionnez de nouveau le GLB et réessayez.',
    signIn: 'Votre session Home Assistant a expiré. Reconnectez-vous et réessayez.',
    access: 'Votre compte ne peut pas importer de fichiers de décoration. Utilisez un compte autorisé à modifier le plan.',
    connection: 'L’envoi a été interrompu. Vérifiez votre connexion à Home Assistant et réessayez.',
    unavailable: 'Home Assistant ne peut pas accepter de fichiers pour le moment. Réessayez un peu plus tard.',
    server: 'Home Assistant n’a pas pu enregistrer le fichier. Vérifiez l’espace libre sur le disque et réessayez.',
    storedIntegrity: 'Le serveur n’a pas pu vérifier la copie enregistrée. Demandez à votre administrateur Home Assistant de vérifier la bibliothèque de décoration.',
    response: 'Le serveur n’a pas confirmé l’envoi. Rouvrez la liste des modèles et réessayez si le fichier en est absent.',
    maximum: 'maximum',
    mib: 'Mio',
  },
};

type Kind = Exclude<keyof typeof en, 'maximum' | 'mib'>;
export type ModelUploadFailure = { kind: Kind; limit?: number };

const reasons: Readonly<Record<string, Kind>> = {
  'invalid_format:file_format': 'fileFormat',
  'invalid_image:stored_integrity': 'storedIntegrity',
  'invalid_model:empty_file': 'emptyFile',
  'invalid_model:empty_geometry': 'emptyGeometry',
  'invalid_model:invalid_texture': 'invalidTexture',
  'unsupported_model:mesh_compression': 'meshCompression',
  'unsupported_model:texture_format': 'textureFormat',
  'unsupported_model:texture_animation': 'textureAnimation',
  'unsupported_model:static': 'staticModel',
  'unsupported_model:primitive_mode': 'primitiveMode',
  'too_large:file_bytes': 'fileBytes',
  'model_limit:geometry_bytes': 'geometryBytes',
  'model_limit:attribute_bytes': 'attributeBytes',
  'model_limit:triangles': 'triangles',
  'model_limit:primitives': 'primitives',
  'model_limit:draw_packets': 'drawPackets',
  'model_limit:texture_edge': 'textureEdge',
  'model_limit:texture_pixels': 'texturePixels',
  'model_limit:node_depth': 'nodeDepth',
  'capacity_exceeded:storage_files': 'storageFiles',
  'capacity_exceeded:storage_bytes': 'storageBytes',
  'capacity_exceeded:low_disk_space': 'disk',
};

const codes: Readonly<Record<string, Kind>> = {
  invalid_model: 'invalidModel',
  invalid_format: 'fileRead',
  unsupported_model: 'unsupportedModel',
  external_model_resource: 'externalResources',
  model_limit: 'modelLimit',
  too_large: 'requestSize',
  capacity_exceeded: 'storage',
  unauthorized: 'access',
  not_ready: 'unavailable',
  io_error: 'server',
};

const has = (table: Readonly<Record<string, Kind>>, key: string) => Object.prototype.hasOwnProperty.call(table, key);

export function modelUploadFailure(status: number, response: unknown): ModelUploadFailure {
  if (status === 401) return { kind: 'signIn' };
  if (status === 403) return { kind: 'access' };
  const { error, reason, limit } = (response ?? {}) as { error?: unknown; reason?: unknown; limit?: unknown };
  const detail = typeof error === 'string' && typeof reason === 'string' ? error + ':' + reason : '';
  if (has(reasons, detail)) {
    return { kind: reasons[detail], limit: typeof limit === 'number' && Number.isSafeInteger(limit) && limit >= 0 ? limit : undefined };
  }
  if (typeof error === 'string' && has(codes, error)) return { kind: codes[error] };
  if (status === 413) return { kind: 'requestSize' };
  if (status === 507) return { kind: 'disk' };
  if (status === 429 || status === 503) return { kind: 'unavailable' };
  if (status >= 500) return { kind: 'server' };
  return { kind: 'response' };
}

export function modelUploadMessage(lang: Lang, failure: ModelUploadFailure): string {
  const text = (key: UploadCopyKey): string => copy[lang as StaticCopyLang]?.[key]
    ?? lazyPropertiesCopy(lang, `upload.${key}`) ?? en[key];
  const { kind, limit } = failure;
  const bytes = kind === 'fileBytes' || kind === 'geometryBytes' || kind === 'attributeBytes' || kind === 'storageBytes';
  const unit = bytes ? ' ' + text('mib') : kind === 'textureEdge' ? ' px' : '';
  const number = limit === undefined ? '' : new Intl.NumberFormat(lang, { maximumFractionDigits: 2 })
    .format(bytes ? limit / (1024 ** 2) : limit);
  return text(kind).replace('{limit}', number ? ' (' + text('maximum') + ' ' + number + unit + ')' : '');
}
