ARG BASE_IMAGE
ARG FROM_IMAGE
FROM ${BASE_IMAGE} AS manamurl
FROM ${FROM_IMAGE}
USER 0:0
COPY scripts/ /opt/manamurl-build/
COPY certificates/ /opt/manamurl-build/certificates/
RUN sh /opt/manamurl-build/prepare-custom.sh
COPY --from=manamurl /opt/manamurl /opt/manamurl
