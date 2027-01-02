# 파일 용도: CMake 빌드 옵션과 GStreamer 연동 타깃을 정의한다.
cmake_minimum_required(VERSION 3.16)
project(media_server VERSION 4.6.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(MEDIA_SERVER_USE_GSTREAMER "Enable GStreamer RTSP server integration" OFF)
option(MEDIA_SERVER_USE_ONNXRUNTIME "Enable ONNX Runtime detectors and local encoders" OFF)
option(MEDIA_SERVER_USE_SIGLIP2 "Enable verified local SigLIP2 visual search encoder" OFF)
set(MEDIA_SERVER_SENTENCEPIECE_ROOT "" CACHE PATH "Isolated SentencePiece installation root")
option(MEDIA_SERVER_REQUIRE_FULL_PROFILE "Require all dependencies used by the full media server build" OFF)
option(MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE "Enable lab-only experimental YouTube source resolver" OFF)
set(MEDIA_SERVER_ONNXRUNTIME_ROOT "" CACHE PATH "ONNX Runtime installation root")

set(MEDIA_SERVER_NATIVE_MEMORY_PREFIX "$ENV{MEDIA_SERVER_NATIVE_MEMORY_PREFIX}" CACHE PATH "Isolated native memory SDK installation")
find_package(PkgConfig QUIET)
set(media_server_gst_packages gstreamer-1.0 gstreamer-rtsp-server-1.0 gstreamer-pbutils-1.0
    gstreamer-app-1.0 gstreamer-video-1.0 gstreamer-webrtc-1.0 gstreamer-sdp-1.0)
if(MEDIA_SERVER_NATIVE_MEMORY_PREFIX)
    include(packaging/native-memory/configure.cmake)
endif()
if(DEFINED MEDIA_SERVER_CONFIGURED_SDK AND NOT "${MEDIA_SERVER_CONFIGURED_SDK}" STREQUAL "${native_root}")
    message(FATAL_ERROR "SDK profile changed. Use a separate build directory.")
elseif(native_root AND NOT DEFINED MEDIA_SERVER_CONFIGURED_SDK AND (GSTREAMER_FOUND OR ONNXRUNTIME_LIBRARY))
    message(FATAL_ERROR "An unbound media SDK cache cannot be used for a native build")
endif()
set(MEDIA_SERVER_CONFIGURED_SDK "${native_root}" CACHE INTERNAL "SDK bound to this build tree")

# 삭제된 녹화의 상세 원장 행을 가역 압축·복구하기 위한 필수 의존성.
# 라이선스 원문: https://zlib.net/zlib_license.html (zlib License).
find_package(ZLIB REQUIRED)

add_library(media_server_runtime STATIC
    src/analysis/analysis_manager.cpp
    src/analysis/analysis_session_service.cpp
    src/analysis/appearance_extractor.cpp
    src/analysis/category_tokens.cpp
    src/analysis/detector_factory.cpp
    src/analysis/dummy_detector.cpp
    src/analysis/event_manager.cpp
    src/analysis/siglip2_encoder.cpp
    src/analysis/event_feature_search_index.cpp
    src/analysis/event_post_dispatcher.cpp
    src/analysis/event_retention_cleanup.cpp
    src/analysis/event_rule_engine.cpp
    src/analysis/event_search_query.cpp
    src/analysis/event_storage.cpp
    src/analysis/incident_memory.cpp
    src/analysis/image_frame_loader.cpp
    src/analysis/intrusion_after_line_crossing_scenario.cpp
    src/analysis/intrusion_dwell_scenario.cpp
    src/analysis/loitering_scenario.cpp
    src/analysis/metadata_subscription_filter.cpp
    src/analysis/object_tracker.cpp
    src/analysis/overlay_renderer.cpp
    src/analysis/raw_video_decoder.cpp
    src/analysis/re_entry_scenario.cpp
    src/analysis/scene_context_builder.cpp
    src/analysis/scenario_engine.cpp
    src/analysis/snapshot_encoder.cpp
    src/analysis/event_snapshot_proof.cpp
    src/analysis/track_state_manager.cpp
    src/analysis/tracked_object_metadata.cpp
    src/analysis/va_runtime_metadata.cpp
    src/analysis/vlm_feature_retention.cpp
    src/analysis/vlm_feature_queue.cpp
    src/analysis/vlm_observation_store.cpp
    src/analysis/wrong_direction_scenario.cpp
    src/analysis/zone_occupancy_scenario.cpp
    src/analysis/yolo_onnx_detector.cpp
    src/app_config.cpp
    src/core/analysis_runtime_port.cpp
    src/core/command_runner.cpp
    src/core/gst_decode_compatibility.cpp
    src/core/packet_byte_budget.cpp
    src/core/shared_stream.cpp
    src/core/source_factory.cpp
    src/core/stream_registry.cpp
    src/core/stream_key.cpp
    src/domain/strict_json.cpp
    src/core/resource_guard.cpp
    src/core/session_manager.cpp
    src/core/source_request_parser.cpp
    src/ingress/gst_pipeline_builder.cpp
    src/ingress/analysis_rule_application_service.cpp
    src/ingress/analysis_frame_application_service.cpp
    src/ingress/va_metadata_application_service.cpp
    src/ingress/event_feature_search_application_service.cpp
    src/ingress/event_storage_application_service.cpp
    src/ingress/event_rule_application_service.cpp
    src/ingress/analysis_session_lifecycle_application_adapter.cpp
    src/ingress/analysis_session_read_application_adapter.cpp
    src/ingress/webrtc_media_application_adapter.cpp
    src/ingress/analysis_rule_registry.cpp
    src/ingress/analysis_overlay_probe.cpp
    src/ingress/appearance_readiness_application_service.cpp
    src/ingress/category_catalog_application_service.cpp
    src/ingress/vlm_observation_application_service.cpp
    src/ingress/incident_memory_application_service.cpp
    src/ingress/event_post_application_service.cpp
    src/ingress/image_codec_application_service.cpp
    src/analysis/analysis_query.cpp
    src/ingress/account_edit_request.cpp
    src/ingress/http_auth.cpp
    src/ingress/onvif_credential_provider.cpp
    src/ingress/onvif_live_import.cpp
    src/ingress/ops_action_execution_deferral.cpp
    src/ingress/ops_event_route_owner.cpp
    src/ingress/rtsp_request_context.cpp
    src/ingress/product_ui_assets.cpp
    src/ingress/product_ui_action_execution_deferral.cpp
    src/ingress/product_ui_auth_pages.cpp
    src/recording/recording_contracts.cpp
    src/recording/recording_search_precedence.cpp
    src/recording/recording_search_snapshots.cpp
    src/recording/recording_search_model.cpp
    src/recording/recording_search_source.cpp
    src/recording/visual_search_index.cpp
    src/recording/evidence_frame_extractor.cpp
    src/recording/evidence_observation.cpp
    src/recording/evidence_package.cpp
    src/recording/va_review_input.cpp
    src/recording/va_review_confirmed_record.cpp
    src/recording/va_review_bound_record.cpp
    src/recording/va_review_record.cpp
    src/recording/va_review_store.cpp
    src/recording/va_review_service.cpp
    src/recording/va_review_transport.cpp
    src/recording/va_review_provider.cpp
    src/recording/va_review_core.cpp
    src/recording/va_review_observer.cpp
    src/recording/va_review_questions.cpp
    src/recording/va_review_material_requests.cpp
    src/recording/evidence_package_store.cpp
    src/recording/evidence_package_builder.cpp
    src/recording/visual_index_store.cpp
    src/recording/visual_index_worker.cpp
    src/recording/visual_frame_decoder.cpp
    src/recording/recording_visual_source.cpp
    src/recording/recording_visual_snapshots.cpp
    src/recording/recording_search_reader.cpp
    src/recording/event_clip_deriver.cpp
    src/recording/event_recording_bridge.cpp
    src/recording/gstreamer_segment_writer.cpp
    src/recording/recording_file_evidence.cpp
    src/recording/recording_journal.cpp
    src/recording/recording_generation_manifest.cpp
    src/recording/recording_generation_active.cpp
    src/recording/recording_generation_cold_mutation.cpp
    src/recording/recording_generation_files.cpp
    src/recording/recording_cutover_input.cpp
    src/recording/recording_generation_receipt.cpp
    src/recording/recording_generation_transaction.cpp
    src/recording/recording_cutover_stage_writer.cpp
    src/recording/recording_catalog_cutover_candidate.cpp
    src/recording/recording_order_history_snapshot.cpp
    src/recording/recording_identity_shard.cpp
    src/recording/recording_catalog_snapshot.cpp
    src/recording/recording_catalog_generation_projection.cpp
    src/recording/recording_media_inspector.cpp
    src/recording/recording_finalize_recovery.cpp
    src/recording/recording_finalize_ticket.cpp
    src/recording/recording_startup_recovery.cpp
    src/recording/recording_catalog.cpp
    src/recording/recording_catalog_snapshot_export.cpp
    src/recording/analysis_observation_projector.cpp
    src/recording/recording_read_service.cpp
    src/recording/recording_timeline_projection.cpp
    src/recording/recording_derived_selection.cpp
    src/recording/recording_derived_job.cpp
    src/recording/recording_derived_job_ready.cpp
    src/recording/recording_derived_job_service.cpp
    src/recording/recording_derived_event_worker.cpp
    src/recording/recording_evidence_observer.cpp
    src/recording/recording_runtime_composition.cpp
    src/recording/recording_derived_remux.cpp
    src/ingress/recording_search_application_service.cpp
    src/ingress/visual_search_application_service.cpp
    src/ingress/evidence_application_service.cpp
    src/ingress/a_record_review_application_service.cpp
    src/ingress/va_review_application_service.cpp
    src/ingress/recording_application_service.cpp
    src/recording/retention_coordinator.cpp
    src/recording/recording_session_service.cpp
    src/recording/recording_supervisor.cpp
    src/ingress/product_ui_components.cpp
    src/ingress/product_ui_client_css.cpp
    src/ingress/product_ui_client_scripts.cpp
    src/ingress/product_ui_css.cpp
    src/ingress/product_ui_js.cpp
    src/ingress/product_ui_ops_sources_script.cpp
    src/ingress/product_ui_ops_users_script.cpp
    src/ingress/product_ui_page_scripts.cpp
    src/ingress/product_ui_server_pages.cpp
    src/ingress/rtsp_egress_session.cpp
    src/ingress/source_view_registry.cpp
    src/ingress/source_view_application_service.cpp
    src/ingress/vlm_profile_json_document.cpp
    src/ingress/vlm_evaluation_promotion.cpp
    src/ingress/vlm_incident_rule_provenance.cpp
    src/ingress/webrtc_egress_session.cpp
    src/ingress/webrtc_gst_utils.cpp
    src/core/webrtc_source_registry.cpp
    src/ingress/webrtc_source_session.cpp
    src/ingress/webrtc_http_server.cpp
    src/ingress/webrtc_http_server_ops_foundation.cpp
    src/ingress/webrtc_http_server_ops_workflows.cpp
    src/ingress/webrtc_http_server_ops_incidents.cpp
    src/ingress/webrtc_http_server_runtime.cpp
    src/ingress/rtsp_adapter.cpp
    src/ingress/gstreamer_rtsp_server.cpp
)

# 두 SDK 프로필 모두 검증된 프런트엔드 바이트를 제품 바이너리에 링크한다.
find_package(Python3 3.9 REQUIRED COMPONENTS Interpreter)
set(vms_bundle_source "${CMAKE_CURRENT_BINARY_DIR}/vms_bundle_data.cpp")
add_custom_target(vms_bundle_assets
    COMMAND "${Python3_EXECUTABLE}" -B "${CMAKE_CURRENT_SOURCE_DIR}/frontend/verify_bundle.py"
    COMMAND "${Python3_EXECUTABLE}" -B "${CMAKE_CURRENT_SOURCE_DIR}/packaging/frontend/embed_bundle.py"
            "${CMAKE_CURRENT_SOURCE_DIR}/frontend" "${vms_bundle_source}"
    BYPRODUCTS "${vms_bundle_source}"
    VERBATIM)
add_dependencies(media_server_runtime vms_bundle_assets)
target_sources(media_server_runtime PRIVATE "${vms_bundle_source}")

add_executable(media_server
    src/application/media_server_application.cpp
    src/main.cpp
)

target_include_directories(media_server_runtime PUBLIC include)
target_link_libraries(media_server_runtime PUBLIC ZLIB::ZLIB)
# 기존 단독 v1 runner의 링크 범위를 바꾸지 않는다. 실제 제품과 B 전용 runner는
# generation backend를 함께 컴파일하여 동일한 v1/B 분기 안전 경계를 검증한다.
target_compile_definitions(media_server_runtime PRIVATE MEDIA_SERVER_ENABLE_RECORDING_GENERATION_BACKEND=1)
target_link_libraries(media_server PRIVATE media_server_runtime)

if(MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE)
    target_sources(media_server_runtime PRIVATE src/core/youtube_resolver.cpp)
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE=1)
else()
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE=0)
endif()

if(MEDIA_SERVER_USE_GSTREAMER)
    if(NOT PkgConfig_FOUND)
        message(FATAL_ERROR "pkg-config is required when MEDIA_SERVER_USE_GSTREAMER=ON")
    endif()
    set(gst_version ">=1.28")
    if(native_root)
        set(gst_version "=1.28.1")
    endif()
    set(gst_requirements)
    foreach(package IN LISTS media_server_gst_packages)
        list(APPEND gst_requirements "${package}${gst_version}")
    endforeach()
    if(native_root)
        pkg_check_modules(GSTREAMER REQUIRED IMPORTED_TARGET NO_CMAKE_PATH NO_CMAKE_ENVIRONMENT_PATH ${gst_requirements})
        foreach(library IN LISTS GSTREAMER_LINK_LIBRARIES)
            get_filename_component(name "${library}" NAME)
            if(name MATCHES "^(lib)?gst")
                media_server_private_path("GStreamer link input" "${library}")
            endif()
        endforeach()
        foreach(directory IN LISTS GSTREAMER_INCLUDE_DIRS)
            if(EXISTS "${directory}/gst")
                media_server_private_path("GStreamer headers" "${directory}/gst/gst.h")
            endif()
        endforeach()
    else()
        pkg_check_modules(GSTREAMER REQUIRED IMPORTED_TARGET ${gst_requirements})
    endif()
    target_link_libraries(media_server_runtime PUBLIC PkgConfig::GSTREAMER)
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_GSTREAMER=1 GST_USE_UNSTABLE_API=1)
else()
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_GSTREAMER=0)
endif()

if(PkgConfig_FOUND)
    pkg_check_modules(PANGOCAIRO QUIET IMPORTED_TARGET pangocairo)
endif()
if(PANGOCAIRO_FOUND)
    target_link_libraries(media_server_runtime PUBLIC PkgConfig::PANGOCAIRO)
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_PANGOCAIRO=1)
else()
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_PANGOCAIRO=0)
endif()

if(PkgConfig_FOUND)
    pkg_check_modules(SQLITE3 QUIET IMPORTED_TARGET sqlite3)
endif()
if(SQLITE3_FOUND)
    target_link_libraries(media_server_runtime PUBLIC PkgConfig::SQLITE3)
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_SQLITE3=1)
else()
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_SQLITE3=0)
endif()

if(PkgConfig_FOUND)
    pkg_check_modules(LIBSODIUM QUIET IMPORTED_TARGET libsodium)
endif()
if(LIBSODIUM_FOUND)
    target_link_libraries(media_server_runtime PUBLIC PkgConfig::LIBSODIUM)
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_LIBSODIUM=1)
elseif(MEDIA_SERVER_USE_GSTREAMER)
    message(FATAL_ERROR "libsodium development files are required for the supported server and first administrator setup")
else()
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_LIBSODIUM=0)
endif()

if(PkgConfig_FOUND)
    pkg_check_modules(OPENSSL QUIET IMPORTED_TARGET openssl)
endif()
if(OPENSSL_FOUND)
    target_link_libraries(media_server_runtime PUBLIC PkgConfig::OPENSSL)
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_OPENSSL=1)
else()
    find_package(OpenSSL QUIET)
    if(OpenSSL_FOUND)
        target_link_libraries(media_server_runtime PUBLIC OpenSSL::SSL OpenSSL::Crypto)
        target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_OPENSSL=1)
    else()
        target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_OPENSSL=0)
    endif()
endif()

if(MEDIA_SERVER_USE_ONNXRUNTIME)
    if(native_root)
        unset(ONNXRUNTIME_INCLUDE_DIR CACHE)
        unset(ONNXRUNTIME_LIBRARY CACHE)
        find_path(ONNXRUNTIME_INCLUDE_DIR onnxruntime_cxx_api.h PATHS "${native_root}/include"
            PATH_SUFFIXES onnxruntime onnxruntime/core/session NO_DEFAULT_PATH)
        find_library(ONNXRUNTIME_LIBRARY onnxruntime PATHS "${native_root}/lib" "${native_root}/lib64"
            PATH_SUFFIXES ${CMAKE_LIBRARY_ARCHITECTURE} NO_DEFAULT_PATH)
        media_server_private_path("ONNX Runtime headers" "${ONNXRUNTIME_INCLUDE_DIR}/onnxruntime_cxx_api.h")
        media_server_private_path("ONNX Runtime C API" "${ONNXRUNTIME_INCLUDE_DIR}/onnxruntime_c_api.h")
        media_server_private_path("ONNX Runtime library" "${ONNXRUNTIME_LIBRARY}")
    elseif(MEDIA_SERVER_ONNXRUNTIME_ROOT)
        unset(ONNXRUNTIME_INCLUDE_DIR CACHE)
        unset(ONNXRUNTIME_LIBRARY CACHE)
        find_path(ONNXRUNTIME_INCLUDE_DIR onnxruntime_cxx_api.h
            PATHS "${MEDIA_SERVER_ONNXRUNTIME_ROOT}/include"
            PATH_SUFFIXES onnxruntime onnxruntime/core/session NO_DEFAULT_PATH)
        find_library(ONNXRUNTIME_LIBRARY onnxruntime
            PATHS "${MEDIA_SERVER_ONNXRUNTIME_ROOT}/lib" "${MEDIA_SERVER_ONNXRUNTIME_ROOT}/lib64"
            PATH_SUFFIXES ${CMAKE_LIBRARY_ARCHITECTURE} NO_DEFAULT_PATH)
    else()
        find_path(ONNXRUNTIME_INCLUDE_DIR
            NAMES onnxruntime_cxx_api.h
            PATHS
                ${MEDIA_SERVER_ONNXRUNTIME_ROOT}/include
                ${MEDIA_SERVER_ONNXRUNTIME_ROOT}/include/onnxruntime/core/session
                /opt/homebrew/include
                /usr/local/include
            PATH_SUFFIXES
                onnxruntime
                onnxruntime/core/session)
        find_library(ONNXRUNTIME_LIBRARY
            NAMES onnxruntime
            PATHS
                ${MEDIA_SERVER_ONNXRUNTIME_ROOT}/lib
                /opt/homebrew/lib
                /usr/local/lib)
    endif()
    if(NOT ONNXRUNTIME_INCLUDE_DIR OR NOT ONNXRUNTIME_LIBRARY)
        message(FATAL_ERROR "ONNX Runtime not found. Set MEDIA_SERVER_ONNXRUNTIME_ROOT or disable MEDIA_SERVER_USE_ONNXRUNTIME.")
    endif()
    target_include_directories(media_server_runtime PUBLIC ${ONNXRUNTIME_INCLUDE_DIR})
    target_link_libraries(media_server_runtime PUBLIC ${ONNXRUNTIME_LIBRARY})
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_ONNXRUNTIME=1)
else()
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_ONNXRUNTIME=0)
endif()


# 선택 모델은 자동 다운로드하지 않는다. 승인된 격리 준비 도구의 prefix를 명시한다.
if(MEDIA_SERVER_USE_SIGLIP2)
    if(NOT MEDIA_SERVER_USE_GSTREAMER)
        message(FATAL_ERROR "SigLIP2 requires MEDIA_SERVER_USE_GSTREAMER=ON for verified video frames.")
    endif()
    if(NOT OPENSSL_FOUND AND NOT OpenSSL_FOUND)
        message(FATAL_ERROR "SigLIP2 requires OpenSSL for verified event snapshot hashes.")
    endif()
    if(NOT MEDIA_SERVER_USE_ONNXRUNTIME OR NOT PkgConfig_FOUND OR NOT MEDIA_SERVER_SENTENCEPIECE_ROOT)
        message(FATAL_ERROR "SigLIP2 requires ONNX Runtime and pkg-config for GLib.")
    endif()
    pkg_check_modules(SIGLIP2_GLIB REQUIRED IMPORTED_TARGET glib-2.0)
    find_path(SENTENCEPIECE_INCLUDE_DIR NAMES sentencepiece_processor.h
        PATHS ${MEDIA_SERVER_SENTENCEPIECE_ROOT}/include NO_DEFAULT_PATH)
    find_library(SENTENCEPIECE_LIBRARY NAMES sentencepiece
        PATHS ${MEDIA_SERVER_SENTENCEPIECE_ROOT}/lib
        PATH_SUFFIXES ${CMAKE_LIBRARY_ARCHITECTURE}
        NO_DEFAULT_PATH)
    if(NOT SENTENCEPIECE_INCLUDE_DIR OR NOT SENTENCEPIECE_LIBRARY)
        message(FATAL_ERROR "SigLIP2 requires MEDIA_SERVER_SENTENCEPIECE_ROOT pointing to a prepared isolated prefix.")
    endif()
    target_include_directories(media_server_runtime PRIVATE ${SENTENCEPIECE_INCLUDE_DIR})
    target_link_libraries(media_server_runtime PUBLIC ${SENTENCEPIECE_LIBRARY} PkgConfig::SIGLIP2_GLIB)
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_SIGLIP2=1)
else()
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_USE_SIGLIP2=0)
endif()

# Linux 패키지는 선택 라이브러리가 빠져도 configure가 성공하는 축소 빌드를 허용하지 않는다.
if(MEDIA_SERVER_REQUIRE_FULL_PROFILE)
    if(NOT MEDIA_SERVER_USE_GSTREAMER OR NOT MEDIA_SERVER_USE_ONNXRUNTIME OR NOT MEDIA_SERVER_USE_SIGLIP2
       OR NOT PANGOCAIRO_FOUND OR NOT SQLITE3_FOUND OR NOT LIBSODIUM_FOUND
       OR (NOT OPENSSL_FOUND AND NOT OpenSSL_FOUND))
        message(FATAL_ERROR "Full profile requires GStreamer, ONNX Runtime, SigLIP2, Pango/Cairo, SQLite, libsodium and OpenSSL")
    endif()
endif()

# 운영 메모리 후보는 같은 비공개 SDK prefix의 공유 예산에 결속한다.
if(MEDIA_SERVER_NATIVE_MEMORY_PREFIX)
    # 별도 prefix로 바뀐 구성에서 이전 cache 항목을 사용하지 않는다.
    unset(NATIVE_MEMORY_INCLUDE_DIR CACHE)
    unset(NATIVE_MEMORY_LIBRARY CACHE)
    find_path(NATIVE_MEMORY_INCLUDE_DIR ms_native_memory.h
        PATHS "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX}/include" NO_DEFAULT_PATH)
    find_library(NATIVE_MEMORY_LIBRARY ms_native_memory
        PATHS "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX}/lib" NO_DEFAULT_PATH)
    if(NOT NATIVE_MEMORY_INCLUDE_DIR OR NOT NATIVE_MEMORY_LIBRARY)
        message(FATAL_ERROR "Private native memory ABI is missing from the selected SDK prefix")
    endif()
    target_include_directories(media_server_runtime PUBLIC "${NATIVE_MEMORY_INCLUDE_DIR}")
    if(NOT MEDIA_SERVER_USE_ONNXRUNTIME OR NOT MEDIA_SERVER_USE_GSTREAMER)
        message(FATAL_ERROR "Native memory profile requires the full media SDKs")
    endif()
    unset(NATIVE_AVUTIL_LIBRARY CACHE)
    find_library(NATIVE_AVUTIL_LIBRARY avutil PATHS "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX}/lib" NO_DEFAULT_PATH)
    if(NOT NATIVE_AVUTIL_LIBRARY)
        message(FATAL_ERROR "Native memory profile requires private libavutil")
    endif()
    target_link_libraries(media_server_runtime PUBLIC "${NATIVE_MEMORY_LIBRARY}" "${NATIVE_AVUTIL_LIBRARY}" ${CMAKE_DL_LIBS})
    media_server_private_path("Native memory header" "${NATIVE_MEMORY_INCLUDE_DIR}/ms_native_memory.h")
    media_server_private_path("Native frame storage header" "${NATIVE_MEMORY_INCLUDE_DIR}/ms_native_storage.hpp")
    media_server_private_path("Native memory library" "${NATIVE_MEMORY_LIBRARY}")
    media_server_private_path("FFmpeg utility library" "${NATIVE_AVUTIL_LIBRARY}")
    get_filename_component(abi_dir "${NATIVE_MEMORY_LIBRARY}" REALPATH)
    get_filename_component(abi_dir "${abi_dir}" DIRECTORY)
    file(RELATIVE_PATH sdk_parent "${abi_dir}" "${native_root}")
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_SDK_PARENT="${sdk_parent}")
    add_custom_command(TARGET media_server POST_BUILD
        COMMAND "${CMAKE_COMMAND}" "-DBINARY=$<TARGET_FILE:media_server>" "-DSDK_PREFIX=${native_root}"
            -DMODE=write -P "${CMAKE_CURRENT_SOURCE_DIR}/packaging/native-memory/binary-binding.cmake"
        VERBATIM)
    target_compile_definitions(media_server_runtime PUBLIC MEDIA_SERVER_NATIVE_MEMORY=1)
endif()

if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
    find_package(Threads REQUIRED)
    target_link_libraries(media_server_runtime PUBLIC Threads::Threads)
endif()
