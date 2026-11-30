# 사설 SDK 프로필의 pkg-config 원본, 실제 헤더·링크 파일과 캐시를 결속한다.
function(media_server_private_path description candidate)
    if(NOT IS_ABSOLUTE "${candidate}" OR NOT EXISTS "${candidate}")
        message(FATAL_ERROR "${description}: private SDK file missing: ${candidate}")
    endif()
    get_filename_component(actual "${candidate}" REALPATH)
    file(RELATIVE_PATH relative "${native_root}" "${actual}")
    if(relative MATCHES "^\\.\\.(/|$)" OR IS_ABSOLUTE "${relative}")
        message(FATAL_ERROR "${description}: ${actual} is outside ${native_root}")
    endif()
endfunction()

get_filename_component(native_root "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX}" REALPATH)
if(NOT IS_DIRECTORY "${native_root}" OR native_root STREQUAL "/" OR NOT PkgConfig_FOUND)
    message(FATAL_ERROR "Native memory profile requires a private SDK prefix and pkg-config")
endif()
if(NOT MEDIA_SERVER_USE_GSTREAMER OR NOT MEDIA_SERVER_USE_ONNXRUNTIME)
    message(FATAL_ERROR "Native memory profile requires GStreamer and ONNX Runtime")
endif()

execute_process(COMMAND python3 -I -B "${CMAKE_CURRENT_LIST_DIR}/pkgconfig_path.py"
    --search-path "${native_root}" "$ENV{PKG_CONFIG_PATH}"
    OUTPUT_VARIABLE private_pc OUTPUT_STRIP_TRAILING_WHITESPACE RESULT_VARIABLE status)
if(NOT status EQUAL 0)
    message(FATAL_ERROR "Cannot bind the installed private media SDK package paths")
endif()
set(ENV{PKG_CONFIG_PATH} "${private_pc}")
foreach(package IN LISTS media_server_gst_packages)
    execute_process(COMMAND python3 -B "${CMAKE_CURRENT_LIST_DIR}/pkgconfig_path.py" "${native_root}" "${PKG_CONFIG_EXECUTABLE}" pcfiledir "${package}"
        OUTPUT_VARIABLE pc_directory OUTPUT_STRIP_TRAILING_WHITESPACE RESULT_VARIABLE status)
    if(NOT status EQUAL 0)
        message(FATAL_ERROR "Missing native GStreamer metadata: ${package}")
    endif()
    media_server_private_path("${package}" "${pc_directory}/${package}.pc")
endforeach()
# FindPkgConfig can retain cached link resolutions across environment changes.
# Require a native build directory and verify resolved libraries on every configure.
if(MEDIA_SERVER_ONNXRUNTIME_ROOT)
    get_filename_component(ort_root "${MEDIA_SERVER_ONNXRUNTIME_ROOT}" REALPATH)
    if(NOT ort_root STREQUAL native_root)
        message(FATAL_ERROR "ONNX Runtime and native memory SDK prefixes differ")
    endif()
endif()


# 구성 단계에서는 호스트 도구가 이미지의 로더 메타데이터만 읽는다.
execute_process(COMMAND "${CMAKE_COMMAND}" "-DSDK_PREFIX=${native_root}"
    -P "${CMAKE_CURRENT_LIST_DIR}/dependency-closure.cmake" RESULT_VARIABLE sdk_closure_status)
if(NOT sdk_closure_status EQUAL 0)
    message(FATAL_ERROR "Native SDK dependency closure is not eligible")
endif()
