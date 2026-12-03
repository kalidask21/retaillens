# Relevance judgments — approved v1

`relevance-fixtures.json` version v1 was approved by the developer on December 3, 2026 and is frozen. No ranking tuning has been performed against it. Candidate examples reference stable seed-42 product IDs. Each generated size/color/edition variant inherits its template-family grade, allowing the same judgments at 10k, 100k and 1M. This intentionally simple synthetic benchmark cannot establish real shopping quality.

| Query                       | Proposed grade-3 families                                                                            |
| --------------------------- | ---------------------------------------------------------------------------------------------------- |
| cilantro                    | cilantro bunch, organic cilantro bunch, fresh coriander leaves cilantro                              |
| organic cilantro            | organic cilantro bunch                                                                               |
| coriander                   | cilantro bunch, organic cilantro bunch, fresh coriander leaves cilantro                              |
| cilantro bunch              | cilantro bunch, organic cilantro bunch                                                               |
| shoes                       | men's running shoes, women's running shoes, men's dress shoes, women's dress shoes, kids trail shoes |
| running shoes               | men's running shoes, women's running shoes                                                           |
| men's running shoes         | men's running shoes                                                                                  |
| women's running shoes       | women's running shoes                                                                                |
| dress shoes                 | men's dress shoes, women's dress shoes                                                               |
| kids trail shoes            | kids trail shoes                                                                                     |
| yoga leggings               | women's yoga leggings                                                                                |
| tee shirt                   | men's cotton tee shirt t-shirt                                                                       |
| wireless headphones         | wireless headphones                                                                                  |
| bluetooth speaker           | portable bluetooth speaker                                                                           |
| kitchen towels              | reusable kitchen towels                                                                              |
| coffee mug                  | ceramic coffee mug                                                                                   |
| family movie                | family movie collection                                                                              |
| board game                  | strategy board game                                                                                  |
| organic coffee              | organic ground coffee                                                                                |
| purple quantum refrigerator | None; expect no results                                                                              |

All other families receive grade 0. The JSON includes candidate examples and proposed grades. Changes require a new version and developer approval before tuning against revised judgments. Anonymous and personalized modes use identical judgments first; preference-specific judgments should be added as a separately approved evaluation set. A changed shoes ranking proves the mechanism executes, not that quality improved.
