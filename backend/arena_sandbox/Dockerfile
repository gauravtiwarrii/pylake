# Supply a reviewed, digest-pinned Python base at build time.
ARG PYTHON_BASE
FROM ${PYTHON_BASE}
RUN pip install --no-cache-dir duckdb==2.0.1
COPY app/arena/sql_worker.py /opt/arena/sql_worker.py
USER 65532:65532
WORKDIR /tmp
ENTRYPOINT ["python", "-I", "/opt/arena/sql_worker.py"]
