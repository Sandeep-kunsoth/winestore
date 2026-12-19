from services.inventory_forecasting import train as forecast
from services.sentiment_analysis import train as sentiment


if __name__ == "__main__":
    for train in (forecast, sentiment):
        _, result = train()
        print(result["version"], result["algorithm"], result["test"])
