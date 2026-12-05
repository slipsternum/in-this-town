from app.core.retry import MAX_WAIT_S, wait_seconds


def test_server_delay_is_honoured_with_jitter_on_top():
    assert wait_seconds(0, 42.0, jitter=lambda: 0.0) == 42.0
    assert wait_seconds(0, 42.0, jitter=lambda: 1.0) == 42.0 + 4.2


def test_server_delay_is_capped():
    assert wait_seconds(0, 600.0, jitter=lambda: 0.0) == MAX_WAIT_S


def test_backoff_doubles_when_the_server_names_no_delay():
    assert [wait_seconds(a, None, jitter=lambda: 0.0) for a in range(4)] == [2.0, 4.0, 8.0, 16.0]


def test_jitter_spreads_calls_that_were_told_the_same_delay():
    waits = {wait_seconds(1, 10.0) for _ in range(20)}
    assert len(waits) > 1 and all(10.0 <= w <= 11.0 for w in waits)
