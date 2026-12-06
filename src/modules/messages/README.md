# Spoken messages

`formatMessage` formats deterministic speech from conversation effects. Customer names and aliases are sanitized without truncation; empty, non-alphanumeric, and over-60-grapheme values throw `UnspeakableNameError`. The integration layer must catch that error and ask for the customer name again rather than speaking a substitute or changing the identity. It must also handle errors after a verified commit without retrying the transaction.

`formatSpokenAmount` accepts only nonnegative safe-integer paise. Negative balances represent a customer advance and are formatted explicitly by the balance and committed messages.
