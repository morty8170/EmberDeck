using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class EventLogReaderTests
{
    [Fact]
    public void Every_event_handle_is_closed_once_also_when_reading_stops_early()
    {
        var handles = Enumerable.Range(1, 5).Select(i => (IntPtr)i).ToArray();
        var closed = new List<IntPtr>();
        // The caller only wants the first event (as the service-block check does).
        var first = EventLogReader.Batch(handles, 4, h => $"event {h}", closed.Add).First();
        Assert.Equal("event 1", first);
        Assert.Equal(handles.Take(4), closed);

        closed.Clear();
        Assert.Equal(["event 1", "event 3"], EventLogReader.Batch(handles, 3, h => h == 2 ? null : $"event {h}", closed.Add).ToArray());
        Assert.Equal(handles.Take(3), closed);
    }
}
