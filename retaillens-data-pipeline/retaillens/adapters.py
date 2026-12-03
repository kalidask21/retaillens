"""Authorized source boundaries. Credentials alone do not authorize scraping."""


class AdapterUnavailable(RuntimeError):
    pass


class AuthorizedAdapter:
    retailer = ""

    def fetch(self):
        raise AdapterUnavailable(
            f"{self.retailer} adapter unavailable: no authorized API/feed configured; use synthetic mode"
        )


class WalmartAdapter(AuthorizedAdapter):
    retailer = "walmart"


class AmazonAdapter(AuthorizedAdapter):
    retailer = "amazon"


class TargetAdapter(AuthorizedAdapter):
    retailer = "target"


ADAPTERS = {a.retailer: a() for a in (WalmartAdapter, AmazonAdapter, TargetAdapter)}
