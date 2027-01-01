"""Turns token counts into cost. When a price changes, add a new row with its start date."""
from datetime import date
from decimal import Decimal

# model: [(valid from, USD per 1M input tokens, USD per 1M output tokens)]
PRICES = {
    "gemini-3.1-flash-lite": [(date(2026, 1, 1), Decimal("0.25"), Decimal("1.50"))],
    "gemini-embedding-001": [(date(2026, 1, 1), Decimal("0.15"), Decimal("0"))],
}
MILLION = Decimal(1_000_000)


def cost_usd(model: str, input_tokens: int, output_tokens: int, on: date | None = None) -> Decimal:
    on = on or date.today()
    _, price_in, price_out = max(row for row in PRICES[model] if row[0] <= on)
    return (input_tokens * price_in + output_tokens * price_out) / MILLION
