using System.Text.Json;
using System.Text.Json.Nodes;

namespace EmberDeck.Services;

/// <summary>
/// What the Epic launcher itself keeps about its products (%LOCALAPPDATA%\com.epicgames.eglv2\cache\prod), as far as EmberDeck needs it: the
/// official pictures of a game, and which products are an Unreal Engine and no game.
/// <list type="bullet">
/// <item><c>catalog-cache.json</c>: <c>items.&lt;catalogue item&gt;.item</c> with <c>keyImages</c> (type and address) and <c>categories</c>.</item>
/// <item><c>product-art-cache.json</c>: <c>entries.&lt;language&gt;:ns:&lt;namespace&gt;.art</c> with <c>portraitUrl</c> and <c>landscapeUrl</c>.</item>
/// <item><c>account\&lt;id&gt;\engines-cache.json</c>: the engines this account can install.</item>
/// </list>
/// Everything here only adds detail: a missing or damaged file never hides a game.
/// </summary>
internal sealed class EpicCatalog
{
    private readonly Dictionary<string, OfficialArt> _items = new(StringComparer.OrdinalIgnoreCase), _products = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _engineItems = new(StringComparer.OrdinalIgnoreCase), _engineApps = new(StringComparer.OrdinalIgnoreCase);

    public static EpicCatalog Read(string root)
    {
        var catalog = new EpicCatalog(); var cache = Path.Combine(root, "cache", "prod");
        Take(Path.Combine(cache, "catalog-cache.json"), catalog.AddItems);
        Take(Path.Combine(cache, "product-art-cache.json"), catalog.AddProducts);
        foreach (var file in EpicLibrary.SafeFiles(Path.Combine(cache, "account"), "engines-cache.json")) Take(file, catalog.AddEngines);
        return catalog;

        static void Take(string file, Action<JsonNode> add)
        {
            try { if (EpicLibrary.SafeRead(file) is { Length: > 0 } json && JsonNode.Parse(json) is { } node) add(node); }
            // Its games then show the cover of another source, or their symbol.
            catch (Exception ex) when (ex is JsonException or InvalidOperationException or ArgumentException) { Log.Swallow("epic-catalog", ex); }
        }
    }

    /// <summary>The official pictures of a product, or null.</summary>
    public OfficialArt? Art(string? space, string? item) =>
        OfficialArt.Joined(item != null ? _items.GetValueOrDefault(item) : null, space != null ? _products.GetValueOrDefault(space) : null);

    /// <summary>An Unreal Engine, not a game: Epic keeps them in a namespace and a category of their own.</summary>
    public bool Engine(string? space, string? item, string? app) =>
        string.Equals(space, "ue", StringComparison.OrdinalIgnoreCase) || item != null && _engineItems.Contains(item) || app != null && _engineApps.Contains(app);

    internal static bool EngineCategory(string? path) => path != null && (path.Equals("engines", StringComparison.OrdinalIgnoreCase) || path.StartsWith("engines/", StringComparison.OrdinalIgnoreCase));

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) && text.Length > 0 ? text : null;

    private void AddItems(JsonNode node)
    {
        foreach (var (id, entry) in (node as JsonObject)?["items"] as JsonObject ?? [])
        {
            if ((entry as JsonObject)?["item"] is not JsonObject item) continue;
            if ((item["categories"] as JsonArray ?? []).Any(category => EngineCategory(Text((category as JsonObject)?["path"])))) _engineItems.Add(id);
            var pictures = (item["keyImages"] as JsonArray ?? []).OfType<JsonObject>().Select(picture => (Type: Text(picture["type"]), Url: Text(picture["url"])))
                .Where(picture => picture.Type != null && OfficialArt.Address(picture.Url) != null).ToList();
            // In the order of the types: the box as the launcher shows it, then the one of the store.
            string[] Of(params string[] types) => [.. types.SelectMany(type => pictures.Where(picture => picture.Type == type).Select(picture => picture.Url!))];
            Keep(_items, id, Of("DieselGameBoxTall", "OfferImageTall"), Of("DieselGameBox", "OfferImageWide"));
        }
    }

    private void AddProducts(JsonNode node)
    {
        foreach (var (key, entry) in (node as JsonObject)?["entries"] as JsonObject ?? [])
        {
            // "de:ns:<namespace>"; an entry by its name in the store ("de:some-game") does not say which game it is.
            if (key.Split(':') is not [_, "ns", { Length: > 0 } space] || (entry as JsonObject)?["art"] is not JsonObject art || _products.ContainsKey(space)) continue;
            string[] One(string name) => OfficialArt.Address(Text(art[name])) is { } address ? [address.AbsoluteUri] : [];
            Keep(_products, space, One("portraitUrl"), One("landscapeUrl"));
        }
    }

    private void AddEngines(JsonNode node)
    {
        foreach (var engine in (node as JsonArray ?? []).OfType<JsonObject>())
            if (Text((engine["appId"] as JsonObject)?["appName"]) is { } app) _engineApps.Add(app);
    }

    private static void Keep(Dictionary<string, OfficialArt> into, string key, string[] covers, string[] wide) { if (covers.Length + wide.Length > 0) into[key] = new(covers, wide); }
}
