"""RQ worker process. Run with: python -m app.workers.worker"""
from redis import Redis
from rq import Queue, Worker
from app.core.config import settings

listen = ["default"]
redis_conn = Redis.from_url(settings.redis_url)

if __name__ == "__main__":
    queues = [Queue(name, connection=redis_conn) for name in listen]
    worker = Worker(queues, connection=redis_conn)
    worker.work()
